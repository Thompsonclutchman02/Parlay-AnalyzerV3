// Build the engine's track record → public/data/track-record.json
//
// Replays every finished match since the model's training cut-off
// (so the model never saw these results while fitting), rebuilds the
// picks the app would have shown before kick-off, and settles them.
//
// Bookmaker prices are DraftKings' last line on ESPN for each match
// (close to kick-off). They are cached in model/data/odds.json, so a
// weekly refresh only downloads the new matches.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../server/model/engine.cjs');
const picks = require('../server/picks.cjs');

const RESULTS = new URL('./data/results.json', import.meta.url);
const ODDS = new URL('./data/odds.json', import.meta.url);
const MODEL = new URL('../server/model/model.json', import.meta.url);
const OUT_DIR = new URL('../public/data/', import.meta.url);
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

const LEAGUE_NAMES = {
  'eng.1': 'Premier League', 'eng.2': 'Championship', 'esp.1': 'La Liga', 'ger.1': 'Bundesliga',
  'ita.1': 'Serie A', 'fra.1': 'Ligue 1', 'ned.1': 'Eredivisie', 'por.1': 'Primeira Liga',
  'sco.1': 'Scottish Prem', 'bel.1': 'Belgian Pro League', 'tur.1': 'Süper Lig',
  'uefa.champions': 'Champions League', 'uefa.europa': 'Europa League', 'uefa.europa.conf': 'Conference League',
};

const { rows, teams: names } = JSON.parse(await readFile(RESULTS, 'utf8'));
const model = JSON.parse(await readFile(MODEL, 'utf8'));
let oddsCache = {};
try { oddsCache = JSON.parse(await readFile(ODDS, 'utf8')); } catch { /* first run */ }

// 1. Pre-match features for every out-of-sample match
const games = [];
engine.replay(rows, model.params, m => {
  if (m.date >= model.trainedThrough) games.push(m);
});

// 2. Closing prices (only for matches not cached yet)
async function fetchOdds(g) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(`${BASE}/${g.slug}/summary?event=${g.id}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return picks.parseBookOdds(await r.json());
    } catch (e) {
      if (i === 3) { console.warn(`  odds failed ${g.slug}/${g.id}: ${e.message}`); return undefined; }
      await new Promise(res => setTimeout(res, 1000 * i));
    }
  }
}
const missing = games.filter(g => !(g.id in oddsCache));
console.log(`${games.length} matches since ${model.trainedThrough}; fetching prices for ${missing.length}`);
let next = 0, done = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (next < missing.length) {
    const g = missing[next++];
    const o = await fetchOdds(g);
    if (o !== undefined) oddsCache[g.id] = o;   // null = ESPN had no prices
    if (++done % 250 === 0) console.log(`  ${done}/${missing.length}`);
  }
}));
await writeFile(ODDS, JSON.stringify(oddsCache));

// 3. Picks and settlement
const round = (v, k = 1) => Math.round(v * 10 ** k) / 10 ** k;
const newAgg = () => ({ n: 0, hits: 0, probSum: 0, quoted: 0, quotedHits: 0, quotedProfit: 0 });
function addTo(agg, rec, won) {
  agg.n++; agg.hits += won; agg.probSum += rec.prob;
  if (!rec.estimated) { agg.quoted++; agg.quotedHits += won; agg.quotedProfit += won ? rec.odds - 1 : -1; }
}
const finish = a => ({
  picks: a.n, won: a.hits,
  hitRate: a.n ? round(a.hits / a.n * 100) : null,
  predicted: a.n ? round(a.probSum / a.n) : null,
  quotedPicks: a.quoted,
  roi: a.quoted ? round(a.quotedProfit / a.quoted * 100) : null,
});

const top = newAgg(), all = newAgg();
const topByMarket = {}, allByMarket = {};
const BUCKETS = [50, 60, 70, 80, 90];
const calib = BUCKETS.map(lo => ({ lo, ...newAgg() }));
const weekly = {};
const recent = [];
const value = newAgg();
const versus = { result: { n: 0, model: 0, book: 0, modelBrier: 0, bookBrier: 0, modelHits: 0, bookHits: 0 },
                 over25: { n: 0, model: 0, book: 0 } };
const relModel = Array.from({ length: 10 }, () => ({ p: 0, y: 0, n: 0 }));
const relBook  = Array.from({ length: 10 }, () => ({ p: 0, y: 0, n: 0 }));
let rated = 0, withBook = 0;

const weekOf = iso => {
  const d = new Date(iso.slice(0, 10) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));   // Monday
  return d.toISOString().slice(0, 10);
};

for (const g of games) {
  if (g.experience < engine.MIN_EXPERIENCE) continue;
  rated++;
  const mod = engine.predictFeatures(model, g.x);
  const book = oddsCache[g.id] || null;
  if (book?.homeWinPct != null) withBook++;
  const pr = picks.pricesFor(book, mod);
  const m = { home: names[g.homeId], away: names[g.awayId], probs: pr.probs, odds: pr.odds,
              oddsEstimated: pr.estimated, priceSource: pr.source, edge: pr.edge, model: mod,
              expectedGoals: round(mod.lambdaHome + mod.lambdaAway, 2) };
  const recs = picks.buildRecs(m);

  recs.forEach((rec, i) => {
    const won = picks.settles(rec.type, g.hg, g.ag) ? 1 : 0;
    addTo(all, rec, won);
    addTo(allByMarket[rec.type] ??= newAgg(), rec, won);
    const b = calib.findLast(c => rec.prob >= c.lo);
    if (b) addTo(b, rec, won);
    if (i === 0) {
      addTo(top, rec, won);
      addTo(topByMarket[rec.type] ??= newAgg(), rec, won);
      const w = weekly[weekOf(g.date)] ??= { n: 0, hits: 0, expected: 0 };
      w.n++; w.hits += won; w.expected += rec.prob / 100;
      recent.push({ date: g.date.slice(0, 10), league: LEAGUE_NAMES[g.slug], home: m.home, away: m.away,
                    score: `${g.hg}–${g.ag}`, pick: rec.label, type: rec.type, prob: rec.prob,
                    odds: rec.odds, estimated: rec.estimated, won: !!won });
    }
  });

  // Model vs bookmaker, on matches that have both
  if (book?.homeWinPct != null) {
    const y = g.hg > g.ag ? 0 : g.hg === g.ag ? 1 : 2;
    const pm = [mod.homeWin, mod.draw, mod.awayWin].map(v => v / 100);
    const pb = [book.homeWinPct, book.drawPct, book.awayWinPct].map(v => v / 100);
    const V = versus.result;
    V.n++;
    V.model -= Math.log(Math.max(pm[y], 1e-9)); V.book -= Math.log(Math.max(pb[y], 1e-9));
    V.modelBrier += pm.reduce((s, q, c) => s + (q - (c === y)) ** 2, 0);
    V.bookBrier  += pb.reduce((s, q, c) => s + (q - (c === y)) ** 2, 0);
    V.modelHits += pm.indexOf(Math.max(...pm)) === y; V.bookHits += pb.indexOf(Math.max(...pb)) === y;
    for (let c = 0; c < 3; c++) {
      const bm = relModel[Math.min(9, Math.floor(pm[c] * 10))], bb = relBook[Math.min(9, Math.floor(pb[c] * 10))];
      bm.p += pm[c]; bm.y += c === y; bm.n++;
      bb.p += pb[c]; bb.y += c === y; bb.n++;
      // Value: the model rates an outcome well above the bookmaker
      if (pm[c] * 100 - pb[c] * 100 >= picks.VALUE_EDGE) {
        const price = [book.homeWin, book.draw, book.awayWin][c];
        addTo(value, { prob: pm[c] * 100, odds: price, estimated: false }, c === y ? 1 : 0);
      }
    }
  }
  if (book?.overUnder === 2.5 && book.overOdds && book.underOdds) {
    const fair = picks.devig(book.overOdds, book.underOdds);
    if (fair) {
      const over = g.hg + g.ag >= 3, po = mod.over25 / 100, pb = fair[0] / 100;
      versus.over25.n++;
      versus.over25.model -= Math.log(over ? po : 1 - po);
      versus.over25.book  -= Math.log(over ? pb : 1 - pb);
      if (po - pb >= picks.VALUE_EDGE / 100) addTo(value, { prob: po * 100, odds: book.overOdds, estimated: false }, over ? 1 : 0);
      if (pb - po >= picks.VALUE_EDGE / 100) addTo(value, { prob: (1 - po) * 100, odds: book.underOdds, estimated: false }, over ? 0 : 1);
    }
  }
}

const mapAgg = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, finish(v)]).sort((a, b) => b[1].picks - a[1].picks));
const per = (v, n) => (n ? Math.round(v / n * 10000) / 10000 : null);
const V = versus.result;
const reliability = arr => arr.map((b, i) => b.n
  ? { bucket: `${i * 10}–${i * 10 + 10}%`, predicted: round(b.p / b.n * 100), actual: round(b.y / b.n * 100), n: b.n } : null).filter(Boolean);

const out = {
  generatedAt: new Date().toISOString(),
  from: model.trainedThrough,
  to: rows.at(-1)[1].slice(0, 10),
  matches: games.length,
  ratedMatches: rated,
  matchesWithBook: withBook,
  model: { trainedThrough: model.trainedThrough, ratingsThrough: model.ratingsThrough, test: model.metrics?.test },
  topPick: finish(top),
  allPicks: finish(all),
  topByMarket: mapAgg(topByMarket),
  allByMarket: mapAgg(allByMarket),
  calibration: calib.map(c => ({ bucket: `${c.lo}%+`, ...finish(c) })).filter(c => c.picks),
  versus: {
    result: { matches: V.n, modelLogLoss: per(V.model, V.n), bookLogLoss: per(V.book, V.n),
              modelBrier: per(V.modelBrier, V.n), bookBrier: per(V.bookBrier, V.n),
              modelAccuracy: V.n ? round(V.modelHits / V.n * 100) : null, bookAccuracy: V.n ? round(V.bookHits / V.n * 100) : null },
    over25: { matches: versus.over25.n, modelLogLoss: per(versus.over25.model, versus.over25.n), bookLogLoss: per(versus.over25.book, versus.over25.n) },
  },
  reliability: { model: reliability(relModel), book: reliability(relBook) },
  value: finish(value),
  weekly: Object.entries(weekly).sort().map(([week, w]) => ({ week, picks: w.n, won: w.hits, expected: round(w.expected, 1) })),
  recent: recent.slice(-60).reverse(),
};

await mkdir(OUT_DIR, { recursive: true });
await writeFile(new URL('track-record.json', OUT_DIR), JSON.stringify(out));
console.log('\nTop pick:', out.topPick, '\nAll picks:', out.allPicks, '\nValue:', out.value, '\nVersus:', out.versus);
