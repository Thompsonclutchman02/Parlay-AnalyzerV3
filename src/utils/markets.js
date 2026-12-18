// Every market we can price for one match, with the model's chance of it landing.
// Uses only what the server already sends: bookmaker-derived probabilities
// (match.probs / match.odds) and the trained model's expected goals
// (match.model), falling back to last-5 scoring when a team has no rating.
// Nothing is invented: a market with no data is left out.

const EST_MARGIN = 0.94;                    // same margin the server uses for estimates
const estPrice = pct => (pct > 0 ? +(100 / pct * EST_MARGIN).toFixed(2) : null);
const r1 = v => +(+v).toFixed(1);

function poissonCdf(lambda, k) {            // P(X <= k)
  let cdf = 0, term = Math.exp(-lambda);
  for (let i = 0; i <= k; i++) { cdf += term; term *= lambda / (i + 1); }
  return cdf;
}

// Each side's expected goals. The trained model (server/model) gives them
// directly; without it, split the expected total by each side's form.
function teamLambdas(m) {
  if (m.model?.lambdaHome > 0 && m.model?.lambdaAway > 0) return { home: m.model.lambdaHome, away: m.model.lambdaAway };
  const xg = m.expectedGoals;
  const h = m.homeTeamStats, a = m.awayTeamStats;
  if (xg == null || h?.avgGoalsScored == null || a?.avgGoalsScored == null
      || h?.avgGoalsConceded == null || a?.avgGoalsConceded == null) return null;
  const hs = (+h.avgGoalsScored + +a.avgGoalsConceded) / 2;
  const as = (+a.avgGoalsScored + +h.avgGoalsConceded) / 2;
  if (hs + as <= 0) return null;
  return { home: xg * hs / (hs + as), away: xg * as / (hs + as) };
}

export const MARKET_GROUPS = ['Result', 'Double chance', 'Goals', 'Team goals', 'Both teams to score'];

export function allMarkets(m) {
  const p = m.probs || {}, o = m.odds || {}, est = m.oddsEstimated || {};
  const out = [];
  const add = (group, type, label, prob, odds, estimated, basis) => {
    if (prob == null || !(prob > 0) || prob >= 100 || !odds) return;
    out.push({ group, type, label, confidence: Math.round(prob), prob: r1(prob), odds: +odds, estimated: !!estimated, basis });
  };
  const book = 'Bookmaker prices';
  const form = m.model ? 'Prediction model' : 'Last-5 scoring model';

  add('Result', 'home_win', `${m.home} win`, p.homeWin, o.homeWin, est.homeWin, book);
  add('Result', 'draw',     'Draw',          p.draw,    o.draw,    est.draw,    book);
  add('Result', 'away_win', `${m.away} win`, p.awayWin, o.awayWin, est.awayWin, book);

  add('Double chance', 'dc_home', `${m.home} or draw`, p.dcHome, o.dcHome, est.dcHome, book);
  add('Double chance', 'dc_away', `${m.away} or draw`, p.dcAway, o.dcAway, est.dcAway, book);
  if (p.homeWin != null && p.awayWin != null) {
    const p12 = p.homeWin + p.awayWin;
    add('Double chance', 'dc_12', `${m.home} or ${m.away}`, p12, estPrice(p12), true, book);
  }

  const xg = m.expectedGoals;
  const goalsBasis = est.over25 ? form : book;
  // Every goals line below comes from one goals model, so 3.5 and the team
  // totals agree with the 1.5 / 2.5 lines the server sends.
  if (p.over15 != null) {
    add('Goals', 'over15',  'Over 1.5 goals',  p.over15,       o.over15,               est.over15, form);
    add('Goals', 'under15', 'Under 1.5 goals', 100 - p.over15, estPrice(100 - p.over15), true,     form);
  }
  if (p.over25 != null) {
    add('Goals', 'over25',  'Over 2.5 goals',  p.over25,       o.over25,               est.over25, goalsBasis);
    add('Goals', 'under25', 'Under 2.5 goals', 100 - p.over25, estPrice(100 - p.over25), true,     goalsBasis);
  }
  // With the trained model, use its own scoreline grid (Dixon–Coles
  // corrected for 0–0 / 1–1) so every goals market agrees with the server.
  const mod = m.model;
  if (mod?.over35 != null) {
    add('Goals', 'over35',  'Over 3.5 goals',  mod.over35,       estPrice(mod.over35),       true, form);
    add('Goals', 'under35', 'Under 3.5 goals', 100 - mod.over35, estPrice(100 - mod.over35), true, form);
  } else if (xg != null) {
    const o35 = (1 - poissonCdf(xg, 3)) * 100;
    add('Goals', 'over35',  'Over 3.5 goals',  o35,       estPrice(o35),       true, form);
    add('Goals', 'under35', 'Under 3.5 goals', 100 - o35, estPrice(100 - o35), true, form);
  }

  if (mod?.btts != null && mod.homeOver05 != null) {
    [['home', m.home, mod.homeOver05, mod.homeOver15], ['away', m.away, mod.awayOver05, mod.awayOver15]].forEach(([side, name, o05, o15]) => {
      add('Team goals', `${side}_o05`, `${name} over 0.5 goals`, o05, estPrice(o05), true, form);
      add('Team goals', `${side}_o15`, `${name} over 1.5 goals`, o15, estPrice(o15), true, form);
    });
    add('Both teams to score', 'btts',    'Both teams score: Yes', mod.btts,       estPrice(mod.btts),       true, form);
    add('Both teams to score', 'btts_no', 'Both teams score: No',  100 - mod.btts, estPrice(100 - mod.btts), true, form);
    return out;
  }

  const lam = teamLambdas(m);
  if (lam) {
    // Team totals: each side's goals ~ Poisson(its share of the expected total)
    [['home', m.home, lam.home], ['away', m.away, lam.away]].forEach(([side, name, l]) => {
      const o05 = (1 - Math.exp(-l)) * 100;
      const o15 = (1 - Math.exp(-l) * (1 + l)) * 100;
      add('Team goals', `${side}_o05`, `${name} over 0.5 goals`, o05, estPrice(o05), true, form);
      add('Team goals', `${side}_o15`, `${name} over 1.5 goals`, o15, estPrice(o15), true, form);
    });

    const yes = (1 - Math.exp(-lam.home)) * (1 - Math.exp(-lam.away)) * 100;
    add('Both teams to score', 'btts',    'Both teams score: Yes', yes,       estPrice(yes),       true, form);
    add('Both teams to score', 'btts_no', 'Both teams score: No',  100 - yes, estPrice(100 - yes), true, form);
  }
  return out;
}

// A quoted (not estimated) price that pays more than the model's chance implies
export const isValue = mk => !mk.estimated && mk.prob / 100 * mk.odds >= 1.05;
