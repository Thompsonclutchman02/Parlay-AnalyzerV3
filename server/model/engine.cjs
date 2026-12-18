// ─────────────────────────────────────────────────────────────
//  Prediction model: shared by the training scripts (model/*.mjs)
//  and the live server, so features are computed the same way in
//  both places.
//
//  1. Ratings. Every finished match updates two numbers per team:
//     an Elo rating (strength, learned across all 14 competitions,
//     so European games link the leagues) and smoothed goals scored
//     and conceded per game (recent attack and defence).
//  2. Features. Before a match, those numbers become a short vector
//     (rating gap, attack, defence, the competition's goal rate).
//  3. Models. A multinomial logistic regression turns the vector
//     into home / draw / away chances, and two Poisson regressions
//     give each side's expected goals, which price every goals market.
// ─────────────────────────────────────────────────────────────

// Starting rating for a team the first time it appears in a league.
// Rough league strength; the cups correct it within a season or two.
const LEAGUE_BASE = {
  'eng.1': 1600, 'esp.1': 1580, 'ger.1': 1570, 'ita.1': 1570, 'fra.1': 1540,
  'por.1': 1500, 'ned.1': 1500, 'bel.1': 1470, 'tur.1': 1460, 'eng.2': 1450,
  'sco.1': 1430,
  'uefa.champions': 1450, 'uefa.europa': 1420, 'uefa.europa.conf': 1380,
};
const UEFA = new Set(['uefa.champions', 'uefa.europa', 'uefa.europa.conf']);
const NEWCOMER_PENALTY = 80;   // promoted sides start below the league average
const START_GOALS = 1.35;      // goals per game before a team has any history

const DEFAULTS = { k: 20, hfa: 65, alpha: 0.12 };

function newState(params = {}) {
  return { p: { ...DEFAULTS, ...params }, teams: {}, leagues: {} };
}

function team(state, id, slug) {
  let t = state.teams[id];
  if (!t) {
    const base = (LEAGUE_BASE[slug] ?? 1450) - (UEFA.has(slug) ? 0 : NEWCOMER_PENALTY);
    t = state.teams[id] = { elo: base, gf: START_GOALS, ga: START_GOALS, n: 0, last: null };
  }
  return t;
}

function league(state, slug) {
  return state.leagues[slug] ?? (state.leagues[slug] = { goals: 2.7, n: 0 });
}

// Pre-match feature vector. Order must match FEATURE_NAMES.
const FEATURE_NAMES = ['eloDiff', 'eloGap', 'homeGF', 'homeGA', 'awayGF', 'awayGA', 'leagueGoals', 'uefa'];

function features(state, slug, homeId, awayId) {
  const h = team(state, homeId, slug), a = team(state, awayId, slug);
  const diff = (h.elo - a.elo) / 100;
  return {
    x: [diff, Math.abs(diff), h.gf, h.ga, a.gf, a.ga, league(state, slug).goals, UEFA.has(slug) ? 1 : 0],
    experience: Math.min(h.n, a.n),
  };
}

// Apply a finished match to the ratings.
function update(state, slug, homeId, awayId, hg, ag) {
  const { k, hfa, alpha } = state.p;
  const h = team(state, homeId, slug), a = team(state, awayId, slug);
  const expH = 1 / (1 + 10 ** (-(h.elo - a.elo + hfa) / 400));
  const score = hg > ag ? 1 : hg === ag ? 0.5 : 0;
  const gd = Math.abs(hg - ag);
  const mult = gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8;   // World Football Elo
  const delta = k * mult * (score - expH);
  h.elo += delta; a.elo -= delta;
  h.gf += alpha * (hg - h.gf); h.ga += alpha * (ag - h.ga);
  a.gf += alpha * (ag - a.gf); a.ga += alpha * (hg - a.ga);
  h.n++; a.n++;
  const L = league(state, slug);
  L.goals += 0.02 * (hg + ag - L.goals); L.n++;
}

// Walk results in kick-off order, recording each match's pre-match
// features before it updates the ratings (no peeking at the result).
function replay(rows, params, onMatch) {
  const state = newState(params);
  for (const r of rows) {
    const [id, date, slug, homeId, awayId, hg, ag] = r;
    if (onMatch) onMatch({ id, date, slug, homeId, awayId, hg, ag, ...features(state, slug, homeId, awayId) });
    update(state, slug, homeId, awayId, hg, ag);
    state.teams[homeId].last = state.teams[awayId].last = date;
  }
  return state;
}

// ── Inference ────────────────────────────────────────────────
const dot = (w, x) => w.reduce((s, wi, i) => s + wi * (i === 0 ? 1 : x[i - 1]), 0);
const scale = (x, m) => x.map((v, i) => (v - m.mean[i]) / m.std[i]);

function poissonPmf(l, n) {
  const out = [Math.exp(-l)];
  for (let i = 1; i <= n; i++) out.push(out[i - 1] * l / i);
  return out;
}

// Model probabilities (0–1) for one feature vector.
function predictRaw(model, x) {
  const z = scale(x, model.scaler);
  const logits = model.result.map(w => dot(w, z));
  const mx = Math.max(...logits);
  const ex = logits.map(v => Math.exp(v - mx));
  const s = ex.reduce((a, b) => a + b, 0);
  const [pH, pD, pA] = ex.map(v => v / s);
  const lh = Math.exp(dot(model.homeGoals, z));
  const la = Math.exp(dot(model.awayGoals, z));
  return { pH, pD, pA, lh, la, ...goalMarkets(lh, la, model.rho ?? 0) };
}

// Dixon–Coles (1997) correction for the four low scorelines. Two
// independent Poisson scores get 0–0 and 1–1 slightly wrong in real
// football (low-scoring games are tighter than independence implies).
// rho < 0 moves probability from 1–0 / 0–1 onto 0–0 / 1–1; the total
// stays exactly 1. Valid while every factor stays positive.
function dcTau(i, j, lh, la, rho) {
  if (i === 0 && j === 0) return 1 - lh * la * rho;
  if (i === 0 && j === 1) return 1 + lh * rho;
  if (i === 1 && j === 0) return 1 + la * rho;
  if (i === 1 && j === 1) return 1 - rho;
  return 1;
}
// Keep rho inside the range where all four factors stay positive
function clampRho(rho, lh, la) {
  const lo = Math.max(-1 / lh, -1 / la), hi = Math.min(1 / (lh * la), 1);
  return Math.min(hi - 1e-6, Math.max(lo + 1e-6, rho));
}

// Goals markets from the scoreline grid (0–10 goals each side).
function goalMarkets(lh, la, rho = 0) {
  const ph = poissonPmf(lh, 10), pa = poissonPmf(la, 10);
  const r = rho ? clampRho(rho, lh, la) : 0;
  let o15 = 0, o25 = 0, o35 = 0, btts = 0, h0 = 0, h1 = 0, a0 = 0, a1 = 0;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const p = ph[i] * pa[j] * (r ? dcTau(i, j, lh, la, r) : 1), t = i + j;
    if (t >= 2) o15 += p;
    if (t >= 3) o25 += p;
    if (t >= 4) o35 += p;
    if (i >= 1 && j >= 1) btts += p;
    if (i === 0) h0 += p; else if (i === 1) h1 += p;
    if (j === 0) a0 += p; else if (j === 1) a1 += p;
  }
  return { o15, o25, o35, btts, home05: 1 - h0, home15: 1 - h0 - h1, away05: 1 - a0, away15: 1 - a0 - a1 };
}

// Probabilities as percentages, one decimal, from a feature vector.
const pct = v => Math.round(v * 1000) / 10;
function predictFeatures(model, x) {
  const r = predictRaw(model, x);
  return {
    homeWin: pct(r.pH), draw: pct(r.pD), awayWin: pct(r.pA),
    over15: pct(r.o15), over25: pct(r.o25), over35: pct(r.o35), btts: pct(r.btts),
    homeOver05: pct(r.home05), homeOver15: pct(r.home15), awayOver05: pct(r.away05), awayOver15: pct(r.away15),
    lambdaHome: Math.round(r.lh * 100) / 100, lambdaAway: Math.round(r.la * 100) / 100,
    rho: model.rho ?? 0,
  };
}

// Live prediction from a ratings snapshot (model.json), or null when
// either team has too little history to rate.
const MIN_EXPERIENCE = 5;
function predictMatch(model, slug, homeId, awayId) {
  if (!model?.state?.teams?.[homeId] || !model.state.teams[awayId]) return null;
  // Work on a throwaway copy so lookups never mutate the snapshot
  const state = { p: model.state.p, teams: { [homeId]: { ...model.state.teams[homeId] }, [awayId]: { ...model.state.teams[awayId] } }, leagues: { ...model.state.leagues } };
  const f = features(state, slug, homeId, awayId);
  if (f.experience < MIN_EXPERIENCE) return null;
  return {
    ...predictFeatures(model, f.x),
    homeElo: Math.round(state.teams[homeId].elo), awayElo: Math.round(state.teams[awayId].elo),
  };
}

module.exports = { FEATURE_NAMES, MIN_EXPERIENCE, newState, features, update, replay, predictRaw, predictFeatures, predictMatch, goalMarkets, dcTau, clampRho, UEFA };
