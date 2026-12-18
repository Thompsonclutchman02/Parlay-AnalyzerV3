// ─────────────────────────────────────────────────────────────
//  Prices, picks and settlement. Pure functions, shared by the live
//  API (server/app.cjs) and the track-record backtest (model/track.mjs)
//  so the record measures exactly the rules the app uses.
// ─────────────────────────────────────────────────────────────

const safeFloat = (v, fb = null) => { const n = parseFloat(v); return isNaN(n) ? fb : n; };

// American moneyline → decimal odds
function mlToDecimal(ml) {
  const n = safeFloat(ml);
  if (n === null) return null;
  if (n > 0) return parseFloat(((n / 100) + 1).toFixed(2));
  if (n < 0) return parseFloat(((100 / Math.abs(n)) + 1).toFixed(2));
  return null;
}

// Remove the bookmaker margin from a set of decimal prices covering
// every outcome of one market. Returns percentages summing to 100.
function devig(...prices) {
  if (prices.some(p => !p || p <= 1)) return null;
  const inv = prices.map(p => 1 / p);
  const sum = inv.reduce((a, b) => a + b, 0);
  return inv.map(x => parseFloat((x / sum * 100).toFixed(1)));
}

// Typical margin a bookmaker builds into a market. Turns a model
// probability into roughly the price you would see, so estimated
// odds are never flattering.
const EST_MARGIN = 0.94;
const estPrice = pct => pct > 0 ? parseFloat((100 / pct * EST_MARGIN).toFixed(2)) : null;

// P(total goals >= k) for a Poisson-distributed total with mean lambda
function poissonAtLeast(lambda, k) {
  let cdf = 0, term = Math.exp(-lambda);
  for (let i = 0; i < k; i++) { cdf += term; term *= lambda / (i + 1); }
  return 1 - cdf;
}

// DraftKings prices from an ESPN summary (pickcenter, else odds).
function parseBookOdds(raw) {
  const dk = raw?.pickcenter?.[0] || raw?.odds?.[0];
  if (!dk) return null;
  const odds = {
    homeWin:   mlToDecimal(dk.homeTeamOdds?.moneyLine),
    draw:      mlToDecimal(dk.drawOdds?.moneyLine),
    awayWin:   mlToDecimal(dk.awayTeamOdds?.moneyLine),
    overUnder: safeFloat(dk.overUnder),
    overOdds:  mlToDecimal(dk.overOdds),
    underOdds: mlToDecimal(dk.underOdds),
  };
  const fair = devig(odds.homeWin, odds.draw, odds.awayWin);
  if (fair) [odds.homeWinPct, odds.drawPct, odds.awayWinPct] = fair;
  if (!odds.homeWin && !odds.awayWin && !odds.overOdds) return null;
  return odds;
}

const MARKETS = ['homeWin', 'draw', 'awayWin', 'dcHome', 'dcAway', 'over15', 'over25'];
const r1 = v => parseFloat((+v).toFixed(1));

// Probability and price for each core market.
//   book     → bookmaker prices (parseBookOdds), or null
//   model    → predictMatch() output, or null
//   formXg   → fallback expected total from last-5 scoring, or null
// Bookmaker prices win where they exist: they are the sharpest number
// available. The model fills the markets the bookmaker doesn't quote
// and is shown beside the book so you can see where they disagree.
function pricesFor(book, model, formXg = null) {
  const probs = {}, odds = {}, estimated = {}, source = {};
  for (const k of MARKETS) { probs[k] = null; odds[k] = null; }
  const set = (k, p, o, est, src) => { probs[k] = r1(p); odds[k] = o; if (est) estimated[k] = true; source[k] = src; };

  if (book?.homeWinPct != null) {
    set('homeWin', book.homeWinPct, book.homeWin, false, 'book');
    set('draw',    book.drawPct,    book.draw,    false, 'book');
    set('awayWin', book.awayWinPct, book.awayWin, false, 'book');
  } else if (model) {
    set('homeWin', model.homeWin, estPrice(model.homeWin), true, 'model');
    set('draw',    model.draw,    estPrice(model.draw),    true, 'model');
    set('awayWin', model.awayWin, estPrice(model.awayWin), true, 'model');
  }
  if (probs.homeWin != null) {
    // Nobody quotes double chance on the feed, so price it from 1X2
    const dcH = probs.homeWin + probs.draw, dcA = probs.awayWin + probs.draw;
    set('dcHome', dcH, estPrice(dcH), true, source.homeWin);
    set('dcAway', dcA, estPrice(dcA), true, source.homeWin);
  }

  if (book?.overUnder === 2.5 && book.overOdds) {
    const ou = devig(book.overOdds, book.underOdds);
    set('over25', ou ? ou[0] : 100 / book.overOdds, book.overOdds, false, 'book');
  } else if (model) {
    set('over25', model.over25, estPrice(model.over25), true, 'model');
  } else if (formXg != null) {
    const p = poissonAtLeast(formXg, 3) * 100;
    set('over25', p, estPrice(p), true, 'form');
  }
  if (model) set('over15', model.over15, estPrice(model.over15), true, 'model');
  else if (formXg != null) {
    const p = poissonAtLeast(formXg, 2) * 100;
    set('over15', p, estPrice(p), true, 'form');
  }

  // Model minus bookmaker, in percentage points, where both exist
  const edge = {};
  if (model && book?.homeWinPct != null) {
    edge.homeWin = r1(model.homeWin - book.homeWinPct);
    edge.draw    = r1(model.draw - book.drawPct);
    edge.awayWin = r1(model.awayWin - book.awayWinPct);
  }
  if (model && source.over25 === 'book') edge.over25 = r1(model.over25 - probs.over25);

  return { probs, odds, estimated, source, edge };
}

// ── Recommendations ──────────────────────────────────────────
// The track record counts a "disagreement" when the model rates an
// outcome at least this many points above the bookmaker's margin-free
// chance. (So far, backing those has lost money: the bookmaker is the
// sharper of the two. See public/data/track-record.json → value.)
const VALUE_EDGE = 5;

function buildRecs(m) {
  const p = m.probs, o = m.odds;
  const hS = m.homeTeamStats, aS = m.awayTeamStats, mod = m.model;
  const recs = [];

  const modelLine = (market, label) => {
    if (!mod || m.priceSource?.[market] !== 'book') return null;
    const mp = { homeWin: mod.homeWin, awayWin: mod.awayWin, over25: mod.over25,
                 dcHome: mod.homeWin + mod.draw, dcAway: mod.awayWin + mod.draw }[market];
    return mp == null ? null : `Model ${r1(mp)}% vs bookmaker ${r1(p[market])}% for ${label}`;
  };

  const add = (type, market, label, reasons) => {
    const prob = p[market], odd = o[market];
    if (odd == null || prob == null) return;
    const dc = { dcHome: ['homeWin', 'draw'], dcAway: ['awayWin', 'draw'] }[market];
    const edge = dc ? (m.edge?.[dc[0]] != null ? r1(m.edge[dc[0]] + m.edge[dc[1]]) : null) : m.edge?.[market];
    recs.push({ type, label, confidence: Math.min(95, Math.round(prob)), odds: odd, prob,
                estimated: !!m.oddsEstimated?.[market], modelEdge: edge ?? null,
                reasons: [modelLine(market, label), ...(reasons || [])].filter(Boolean) });
  };

  const formLines = s => [
    s?.last5Results?.length   ? `Last ${s.last5Results.length}: ${s.last5Results.join('')}` : null,
    s?.seasonRecord           ? `Record: ${s.seasonRecord.w}W-${s.seasonRecord.d}D-${s.seasonRecord.l}L` : null,
    s?.avgGoalsScored != null ? `Scores avg ${Number(s.avgGoalsScored).toFixed(1)}/game` : null,
  ];
  const hR = formLines(hS), aR = formLines(aS);
  if (mod) {
    hR.unshift(`Rating ${mod.homeElo} vs ${mod.awayElo}`);
    aR.unshift(`Rating ${mod.awayElo} vs ${mod.homeElo}`);
  }
  const gR = [
    m.expectedGoals != null ? `Model expects ${m.expectedGoals} goals` : null,
    hS?.avgGoalsScored != null && aS?.avgGoalsScored != null
      ? `Combined avg ${(Number(hS.avgGoalsScored) + Number(aS.avgGoalsScored)).toFixed(1)} goals/game` : null,
  ];

  if (p.homeWin >= 55) add('home_win', 'homeWin', `${m.home} Win`,     hR);
  if (p.awayWin >= 55) add('away_win', 'awayWin', `${m.away} Win`,     aR);
  if (p.over25  >= 55) add('over25',   'over25',  'Over 2.5 Goals',    gR);
  if (p.over15  >= 75) add('over15',   'over15',  'Over 1.5 Goals',    gR);
  if (p.dcHome  >= 70) add('dc_home',  'dcHome',  `${m.home} or Draw`, hR);
  if (p.dcAway  >= 70) add('dc_away',  'dcAway',  `${m.away} or Draw`, aR);
  return recs.sort((a, b) => b.confidence - a.confidence);
}

// ── Settlement ───────────────────────────────────────────────
// Did a pick win, given the full-time score? Covers every market the
// app offers (server recs and the client's market picker).
// Returns true / false, or null for a market we can't settle.
function settles(type, hg, ag) {
  const t = hg + ag;
  switch (type) {
    case 'home_win': return hg > ag;
    case 'away_win': return ag > hg;
    case 'draw':     return hg === ag;
    case 'dc_home':  return hg >= ag;
    case 'dc_away':  return ag >= hg;
    case 'dc_12':    return hg !== ag;
    case 'over15':   return t >= 2;
    case 'under15':  return t <= 1;
    case 'over25':   return t >= 3;
    case 'under25':  return t <= 2;
    case 'over35':   return t >= 4;
    case 'under35':  return t <= 3;
    case 'home_o05': return hg >= 1;
    case 'home_o15': return hg >= 2;
    case 'away_o05': return ag >= 1;
    case 'away_o15': return ag >= 2;
    case 'btts':     return hg >= 1 && ag >= 1;
    case 'btts_no':  return hg === 0 || ag === 0;
    default:         return null;
  }
}

module.exports = {
  mlToDecimal, devig, estPrice, EST_MARGIN, poissonAtLeast, parseBookOdds,
  pricesFor, buildRecs, settles, VALUE_EDGE, MARKETS,
};
