// Train the match model and write server/model/model.json.
//
//   node model/train.mjs              → tune, fit, evaluate, save
//   node model/train.mjs --state-only → keep the fitted weights, only
//                                       replay results to refresh team
//                                       ratings (the weekly refresh)
//
// Time split (no shuffling: football is a time series):
//   burn-in   2021              ratings settle, not used for fitting
//   train     2022-01 → 2025-06
//   validate  2025-26 season    picks the rating settings (k, alpha)
//   final fit 2022-01 → 2026-06 with the chosen settings
//   test      2026-07 → today   never seen while fitting: the honest score
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../server/model/engine.cjs');

const RESULTS = new URL('./data/results.json', import.meta.url);
const MODEL = new URL('../server/model/model.json', import.meta.url);
const BURN_IN_END = '2022-01-01';
const VAL_START = '2025-07-01';
const TEST_START = '2026-07-01';
const L2 = 1e-3;

const { rows, teams: teamNames } = JSON.parse(await readFile(RESULTS, 'utf8'));
const stateOnly = process.argv.includes('--state-only');

// ── Fitting ──────────────────────────────────────────────────
function scalerFor(X) {
  const d = X[0].length, n = X.length;
  const mean = Array(d).fill(0), std = Array(d).fill(0);
  for (const x of X) x.forEach((v, i) => { mean[i] += v / n; });
  for (const x of X) x.forEach((v, i) => { std[i] += (v - mean[i]) ** 2 / n; });
  return { mean, std: std.map(s => Math.sqrt(s) || 1) };
}
const withBias = (X, sc) => X.map(x => [1, ...x.map((v, i) => (v - sc.mean[i]) / sc.std[i])]);

// Softmax regression, full-batch gradient descent with Adam.
function fitSoftmax(Z, y, classes = 3, iters = 1500, lr = 0.05) {
  const n = Z.length, d = Z[0].length;
  const W = Array.from({ length: classes }, () => Array(d).fill(0));
  const m = W.map(r => r.map(() => 0)), v = W.map(r => r.map(() => 0));
  for (let t = 1; t <= iters; t++) {
    const G = W.map(r => r.map(() => 0));
    for (let i = 0; i < n; i++) {
      const z = Z[i];
      const logits = W.map(w => w.reduce((s, wj, j) => s + wj * z[j], 0));
      const mx = Math.max(...logits);
      const ex = logits.map(l => Math.exp(l - mx));
      const s = ex.reduce((a, b) => a + b, 0);
      for (let c = 0; c < classes; c++) {
        const g = ex[c] / s - (y[i] === c ? 1 : 0);
        for (let j = 0; j < d; j++) G[c][j] += g * z[j] / n;
      }
    }
    for (let c = 0; c < classes; c++) for (let j = 0; j < d; j++) {
      const g = G[c][j] + (j ? L2 * W[c][j] : 0);
      m[c][j] = 0.9 * m[c][j] + 0.1 * g;
      v[c][j] = 0.999 * v[c][j] + 0.001 * g * g;
      W[c][j] -= lr * (m[c][j] / (1 - 0.9 ** t)) / (Math.sqrt(v[c][j] / (1 - 0.999 ** t)) + 1e-8);
    }
  }
  return W;
}

// Solve A x = b (small dense system) by Gaussian elimination.
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// Poisson regression (log link) by Newton–Raphson.
function fitPoisson(Z, y, iters = 30) {
  const n = Z.length, d = Z[0].length;
  const mean = y.reduce((a, b) => a + b, 0) / n;
  let w = Array(d).fill(0); w[0] = Math.log(mean);
  for (let t = 0; t < iters; t++) {
    const g = Array(d).fill(0), H = Array.from({ length: d }, () => Array(d).fill(0));
    for (let i = 0; i < n; i++) {
      const z = Z[i], mu = Math.exp(z.reduce((s, zj, j) => s + zj * w[j], 0));
      for (let j = 0; j < d; j++) {
        g[j] += (y[i] - mu) * z[j] / n;
        for (let k = 0; k < d; k++) H[j][k] += mu * z[j] * z[k] / n;
      }
    }
    for (let j = 1; j < d; j++) { g[j] -= L2 * w[j]; H[j][j] += L2; }
    const step = solve(H, g);
    w = w.map((wj, j) => wj + step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return w;
}

// ── Evaluation ───────────────────────────────────────────────
const label = m => (m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2);
function evaluate(model, set, baseRates) {
  let ll = 0, llBase = 0, brier = 0, hits = 0, ou = 0, ouBase = 0;
  const overRate = baseRates.over25;
  for (const m of set) {
    const p = engine.predictRaw(model, m.x), probs = [p.pH, p.pD, p.pA], y = label(m);
    ll -= Math.log(Math.max(probs[y], 1e-12));
    llBase -= Math.log(baseRates.result[y]);
    brier += probs.reduce((s, q, c) => s + (q - (c === y ? 1 : 0)) ** 2, 0);
    if (probs.indexOf(Math.max(...probs)) === y) hits++;
    const over = m.hg + m.ag >= 3;
    ou -= Math.log(over ? p.o25 : 1 - p.o25);
    ouBase -= Math.log(over ? overRate : 1 - overRate);
  }
  const n = set.length, r = v => Math.round(v / n * 10000) / 10000;
  return { matches: n, logLoss: r(ll), logLossBaseline: r(llBase), brier: r(brier),
           accuracy: Math.round(hits / n * 1000) / 10, over25LogLoss: r(ou), over25LogLossBaseline: r(ouBase) };
}

function collect(params) {
  const all = [];
  const state = engine.replay(rows, params, m => all.push(m));
  return { all, state };
}

function fit(train, params) {
  const X = train.map(m => m.x);
  const scaler = scalerFor(X);
  const Z = withBias(X, scaler);
  return {
    params, scaler,
    result: fitSoftmax(Z, train.map(label)),
    homeGoals: fitPoisson(Z, train.map(m => m.hg)),
    awayGoals: fitPoisson(Z, train.map(m => m.ag)),
  };
}

function baseRatesOf(train) {
  const c = [0, 0, 0]; let o = 0;
  for (const m of train) { c[label(m)]++; if (m.hg + m.ag >= 3) o++; }
  return { result: c.map(v => v / train.length), over25: o / train.length };
}

// ── Dixon–Coles rho ──────────────────────────────────────────
// The Poisson part of the likelihood doesn't depend on rho, so rho is
// the value that maximises sum(log tau) over the training scorelines.
// Golden-section search on [-0.3, 0.3] (the literature finds ~ -0.1).
function fitRho(model, train) {
  const games = train.map(m => {
    const r = engine.predictRaw({ ...model, rho: 0 }, m.x);
    return [m.hg, m.ag, r.lh, r.la];
  }).filter(([hg, ag]) => hg <= 1 && ag <= 1);       // tau = 1 elsewhere
  const ll = rho => games.reduce((s, [hg, ag, lh, la]) =>
    s + Math.log(engine.dcTau(hg, ag, lh, la, engine.clampRho(rho, lh, la))), 0);
  let a = -0.3, b = 0.3;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 60; i++) {
    const c = b - g * (b - a), d = a + g * (b - a);
    if (ll(c) > ll(d)) b = d; else a = c;
  }
  return Math.round((a + b) / 2 * 10000) / 10000;
}

// Log loss of the scoreline-based markets, plus exact-score log loss.
function goalsEval(model, set) {
  const sum = { over15: 0, over25: 0, btts: 0, homeScores: 0, awayScores: 0, exactScore: 0 };
  const ll = (p, y) => -Math.log(Math.min(1 - 1e-9, Math.max(1e-9, y ? p : 1 - p)));
  for (const m of set) {
    const r = engine.predictRaw(model, m.x), t = m.hg + m.ag;
    sum.over15 += ll(r.o15, t >= 2); sum.over25 += ll(r.o25, t >= 3);
    sum.btts += ll(r.btts, m.hg >= 1 && m.ag >= 1);
    sum.homeScores += ll(r.home05, m.hg >= 1); sum.awayScores += ll(r.away05, m.ag >= 1);
    const pmf = (l, k) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
    const rho = model.rho ? engine.clampRho(model.rho, r.lh, r.la) : 0;
    const ps = pmf(r.lh, m.hg) * pmf(r.la, m.ag) * (rho ? engine.dcTau(m.hg, m.ag, r.lh, r.la, rho) : 1);
    sum.exactScore -= Math.log(Math.max(ps, 1e-12));
  }
  return Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, Math.round(v / set.length * 10000) / 10000]));
}

// Share of 0–0 and 1–1 results: predicted vs what happened
function lowScoreCheck(model, set) {
  let p00 = 0, p11 = 0, y00 = 0, y11 = 0;
  for (const m of set) {
    const r = engine.predictRaw(model, m.x);
    const rho = model.rho ? engine.clampRho(model.rho, r.lh, r.la) : 0;
    const base = Math.exp(-r.lh - r.la);
    p00 += base * (rho ? engine.dcTau(0, 0, r.lh, r.la, rho) : 1);
    p11 += base * r.lh * r.la * (rho ? engine.dcTau(1, 1, r.lh, r.la, rho) : 1);
    y00 += m.hg === 0 && m.ag === 0; y11 += m.hg === 1 && m.ag === 1;
  }
  const pc = v => Math.round(v / set.length * 1000) / 10;
  return { predicted00: pc(p00), actual00: pc(y00), predicted11: pc(p11), actual11: pc(y11) };
}

// Decide on the validation season (like k and alpha), then refit rho on
// the full training window and only *report* the test season.
function rhoReport(val, final) {
  const rhoVal = fitRho(val.fitted, val.train);
  const vWithout = goalsEval({ ...val.fitted, rho: 0 }, val.set);
  const vWith = goalsEval({ ...val.fitted, rho: rhoVal }, val.set);
  const kept = vWith.exactScore < vWithout.exactScore && vWith.btts + vWith.over15 <= vWithout.btts + vWithout.over15;

  const rho = fitRho(final.fitted, final.train);
  const without = { ...final.fitted, rho: 0 }, withDc = { ...final.fitted, rho };
  const report = {
    rho, kept,
    validation: { rho: rhoVal, without: vWithout, with: vWith, lowScores: { without: lowScoreCheck({ ...val.fitted, rho: 0 }, val.set), with: lowScoreCheck({ ...val.fitted, rho: rhoVal }, val.set) } },
    test: { without: goalsEval(without, final.set), with: goalsEval(withDc, final.set),
            lowScores: { without: lowScoreCheck(without, final.set), with: lowScoreCheck(withDc, final.set) } },
  };
  console.log(`\nDixon–Coles: rho ${rhoVal} on validation, ${rho} on the full training window`);
  console.log('Validation season (decides):');
  console.table({ 'independent Poisson': { ...vWithout, ...report.validation.lowScores.without }, 'Dixon–Coles': { ...vWith, ...report.validation.lowScores.with } });
  console.log('Test season (reported only):');
  console.table({ 'independent Poisson': { ...report.test.without, ...report.test.lowScores.without }, 'Dixon–Coles': { ...report.test.with, ...report.test.lowScores.with } });
  console.log(kept ? 'Kept: better on the validation season.' : 'Not kept: no better on the validation season.');
  return report;
}

const inRange = (m, from, to) => m.date >= from && (!to || m.date < to);
const round = (v, k = 5) => Math.round(v * 10 ** k) / 10 ** k;

function snapshot(state) {
  const teams = {};
  for (const [id, t] of Object.entries(state.teams)) {
    teams[id] = { elo: round(t.elo, 1), gf: round(t.gf, 3), ga: round(t.ga, 3), n: t.n, last: t.last?.slice(0, 10) ?? null };
  }
  const leagues = {};
  for (const [slug, l] of Object.entries(state.leagues)) leagues[slug] = { goals: round(l.goals, 3), n: l.n };
  return { p: state.p, teams, leagues };
}

let model;
if (stateOnly) {
  model = JSON.parse(await readFile(MODEL, 'utf8'));
  const { state } = collect(model.params);
  model.state = snapshot(state);
} else {
  // 1. Tune rating settings on the 2025-26 season
  const grid = [];
  for (const k of [15, 20, 25, 30]) for (const alpha of [0.08, 0.12, 0.18]) grid.push({ k, hfa: 65, alpha });
  let best = null;
  for (const params of grid) {
    const { all } = collect(params);
    const train = all.filter(m => inRange(m, BURN_IN_END, VAL_START));
    const val = all.filter(m => inRange(m, VAL_START, TEST_START));
    const fitted = fit(train, params);
    const score = evaluate(fitted, val, baseRatesOf(train));
    console.log(`k=${params.k} alpha=${params.alpha}  val log loss ${score.logLoss}  O2.5 ${score.over25LogLoss}`);
    if (!best || score.logLoss + score.over25LogLoss < best.score.logLoss + best.score.over25LogLoss) best = { params, score, fitted, train, val };
  }
  console.log(`\nChosen: k=${best.params.k} alpha=${best.params.alpha}`);

  // 2. Refit on everything before the test window, score the test window
  const { all, state } = collect(best.params);
  const train = all.filter(m => inRange(m, BURN_IN_END, TEST_START));
  const test = all.filter(m => inRange(m, TEST_START));
  const fitted = fit(train, best.params);
  const base = baseRatesOf(train);
  const dc = rhoReport({ fitted: best.fitted, train: best.train, set: best.val }, { fitted, train, set: test });
  fitted.rho = dc.kept ? dc.rho : 0;
  const metrics = {
    dixonColes: dc,
    validation: { from: VAL_START, to: TEST_START, ...best.score },
    test: { from: TEST_START, to: rows.at(-1)[1].slice(0, 10), ...evaluate(fitted, test, base) },
    trainMatches: train.length,
    baseRates: { home: round(base.result[0], 4), draw: round(base.result[1], 4), away: round(base.result[2], 4), over25: round(base.over25, 4) },
  };
  model = {
    version: 1,
    trainedAt: new Date().toISOString(),
    trainedThrough: TEST_START,
    featureNames: engine.FEATURE_NAMES,
    ...fitted,
    metrics,
    state: snapshot(state),
  };
  console.log('\nTest (2026-07 → today):', metrics.test);
}

model.ratingsThrough = rows.at(-1)[1].slice(0, 10);
model.teamNames = teamNames;
await writeFile(MODEL, JSON.stringify(model));
console.log(`\nSaved server/model/model.json (ratings through ${model.ratingsThrough})`);
