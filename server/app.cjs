// ─────────────────────────────────────────────────────────────
//  Parlay Analyzer – Express app (shared by local dev and Vercel)
//
//  Local:  node server.cjs        (listens on :3001, Vite proxies /api)
//  Vercel: api/index.js           (exports this app as a serverless function)
//
//  Data source: ESPN only (no FotMob required)
//
//  Flow:
//  1. ESPN Scoreboard  →  all fixtures + eventIds + team IDs + records + form
//     GET site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates=YYYYMMDD
//
//  2. ESPN Summary per event  →  last-5 details, match stats, odds, standings, H2H
//     GET site.api.espn.com/apis/site/v2/sports/soccer/{slug}/summary?event={eventId}
//
//  Field paths confirmed from live API responses.
// ─────────────────────────────────────────────────────────────

const express = require('express');
const axios   = require('axios');

const app = express();

// The frontend calls /api on its own origin (Vite proxy in dev, same
// deployment on Vercel), so no CORS layer is needed.
app.use(express.json({ limit: '200kb' }));

// ── League map ────────────────────────────────────────────────
const LEAGUES = {
  // ── Top 7 (original) ──────────────────────────────────────
  PL:   { name: 'Premier League',      flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', slug: 'eng.1'            },
  UCL:  { name: 'Champions League',    flag: '🇪🇺', slug: 'uefa.champions'     },
  UEL:  { name: 'Europa League',       flag: '🇪🇺', slug: 'uefa.europa'        },
  LL:   { name: 'La Liga',             flag: '🇪🇸', slug: 'esp.1'              },
  BL:   { name: 'Bundesliga',          flag: '🇩🇪', slug: 'ger.1'              },
  L1:   { name: 'Ligue 1',             flag: '🇫🇷', slug: 'fra.1'              },
  SA:   { name: 'Serie A',             flag: '🇮🇹', slug: 'ita.1'              },
  // ── Added — user's betslips include these leagues ─────────
  EL:   { name: 'Eredivisie',          flag: '🇳🇱', slug: 'ned.1'              },  // NEC Nijmegen, PSV, etc.
  POR:  { name: 'Primeira Liga',       flag: '🇵🇹', slug: 'por.1'              },  // Santa Clara, Vitoria SC
  CHAMP:{ name: 'Championship',        flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', slug: 'eng.2'            },  // QPR, Middlesbrough
  CONF: { name: 'Conference League',   flag: '🇪🇺', slug: 'uefa.europa.conf'   },
  SPL:  { name: 'Scottish Prem',       flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', slug: 'sco.1'             },
  BEL:  { name: 'Belgian Pro League',  flag: '🇧🇪', slug: 'bel.1'              },
  TUR:  { name: 'Süper Lig',           flag: '🇹🇷', slug: 'tur.1'              },
};

const MAX_RANGE_DAYS   = 7;   // one request never fans out past a week
const ESPN_CONCURRENCY = 12;  // simultaneous requests to ESPN

const HDRS = {
  'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
  'Accept':          'application/json',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer':         'https://www.espn.com/',
};

// ── Helpers ───────────────────────────────────────────────────
const safeInt   = (v, fb = 0)    => { const n = parseInt(v, 10);  return isNaN(n) ? fb : n; };
const safeFloat = (v, fb = null) => { const n = parseFloat(v);    return isNaN(n) ? fb : n; };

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

// P(total goals >= k) for a Poisson-distributed total with mean lambda
function poissonAtLeast(lambda, k) {
  let cdf = 0, term = Math.exp(-lambda);
  for (let i = 0; i < k; i++) { cdf += term; term *= lambda / (i + 1); }
  return 1 - cdf;
}

// Typical margin a bookmaker builds into a two-way goals market. Used
// to turn a model probability into the price you would roughly see on
// SportyBet, so estimated odds are not flattering.
const EST_MARGIN = 0.94;
const estPrice = pct => pct > 0 ? parseFloat((100 / pct * EST_MARGIN).toFixed(2)) : null;

// Expected total goals from both teams' last-5 scoring and conceding,
// shrunk toward a typical 2.6 goals per game because five matches is a
// small sample. Returns null without form data for both sides.
const LEAGUE_AVG_GOALS = 2.6;
function expectedGoals(homeForm, awayForm) {
  const n = Math.min(homeForm?.scored?.length || 0, awayForm?.scored?.length || 0);
  if (n < 3 || homeForm.avgGF == null || awayForm.avgGF == null) return null;
  const home = (homeForm.avgGF + awayForm.avgGA) / 2;
  const away = (awayForm.avgGF + homeForm.avgGA) / 2;
  const w = n / (n + 3);
  return w * (home + away) + (1 - w) * LEAGUE_AVG_GOALS;
}

// Parse ESPN W-D-L record string "8-8-16" → { w, d, l }
// Soccer uses wins-draws-losses order
function parseRecord(records, type) {
  if (!Array.isArray(records)) return null;
  const rec = records.find(r =>
    (r.type || '').toLowerCase() === type ||
    (r.name || '').toLowerCase() === type
  );
  if (!rec?.summary) return null;
  const parts = rec.summary.split('-').map(Number);
  if (parts.length >= 3 && !parts.some(isNaN)) return { w: parts[0], d: parts[1], l: parts[2] };
  // 2-part summary like "32" means points
  return null;
}

// Build stats map from statistics array: { statName: displayValue }
function statsMap(statsArr) {
  const m = {};
  for (const s of statsArr || []) {
    if (s.name) m[s.name] = s.displayValue ?? String(s.value ?? '');
  }
  return m;
}

// ── TTL cache ─────────────────────────────────────────────────
//  Entries expire so live scores and kick-off status keep moving.
//  Scoreboards change minute to minute; summaries (form, H2H,
//  odds) change slowly.
const SB_TTL_MS      = 60 * 1000;
const SUMMARY_TTL_MS = 10 * 60 * 1000;

function cacheGet(cache, key) {
  const hit = cache[key];
  if (!hit) return undefined;
  if (Date.now() > hit.expires) { delete cache[key]; return undefined; }
  return hit.value;
}
function cacheSet(cache, key, value, ttl) {
  cache[key] = { value, expires: Date.now() + ttl };
  return value;
}

// Run async jobs with a cap on how many hit ESPN at once.
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ─────────────────────────────────────────────────────────────
//  STEP 1: ESPN Scoreboard
//  Returns array of event objects with all data we need
// ─────────────────────────────────────────────────────────────
const sbCache = {}; // `${slug}:${dateStr}` → { value: events[], expires }

async function fetchScoreboard(slug, dateStr) {
  const key = `${slug}:${dateStr}`;
  const cached = cacheGet(sbCache, key);
  if (cached) return cached;

  // ESPN soccer scoreboards group matches across a multi-day matchweek window.
  // Query ±1 day around the target date so we never miss matches ESPN indexes
  // on a neighbouring date (timezone boundaries, late-night kick-offs, etc.).
  // The calling route filters results back to the user's requested range.
  const base = new Date(`${dateStr.slice(0,4)}-${dateStr.slice(4,6)}-${dateStr.slice(6,8)}`);
  const prev = new Date(base); prev.setUTCDate(base.getUTCDate() - 1);
  const next = new Date(base); next.setUTCDate(base.getUTCDate() + 1);
  const from = prev.toISOString().slice(0,10).replace(/-/g,'');
  const to   = next.toISOString().slice(0,10).replace(/-/g,'');

  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${from}-${to}&limit=200`;
  try {
    const r = await axios.get(url, { headers: HDRS, timeout: 14000 });
    const raw = r.data?.events || [];
    console.log(`  Scoreboard ${slug}/${dateStr}: ${raw.length} events`);

    const events = raw.map(ev => {
      const comp  = ev.competitions?.[0] || {};
      const homeC = comp.competitors?.find(c => c.homeAway === 'home') || {};
      const awayC = comp.competitors?.find(c => c.homeAway === 'away') || {};

      const homeTeam = homeC.team || {};
      const awayTeam = awayC.team || {};

      // ── Status ──
      const status = comp.status?.type || {};
      const isCompleted = status.completed === true;
      const isLive      = status.state === 'in';
      const isScheduled = status.state === 'pre';
      const statusText  = status.shortDetail || status.detail || '';

      // ── Scores ──
      const homeScore = homeC.score != null ? safeInt(homeC.score) : null;
      const awayScore = awayC.score != null ? safeInt(awayC.score) : null;

      // ── Records (from scoreboard — type:"total") ──
      // Soccer records: summary format "W-D-L" e.g. "8-8-16"
      const homeRecord = parseRecord(homeC.records, 'total');
      const awayRecord = parseRecord(awayC.records, 'total');

      // ── Points (from records type:"points") ──
      const homePointsRec = homeC.records?.find(r => r.type === 'points');
      const awayPointsRec = awayC.records?.find(r => r.type === 'points');
      const homePoints = homePointsRec ? safeInt(homePointsRec.summary) : null;
      const awayPoints = awayPointsRec ? safeInt(awayPointsRec.summary) : null;

      // ── Form string "WLLDW" ──
      const homeFormStr = homeTeam.form || homeC.form || '';
      const awayFormStr = awayTeam.form || awayC.form || '';
      const parseFormStr = s => s.split('').map(c => c === 'W' ? 'W' : c === 'L' ? 'L' : 'D').slice(-5);

      // ── Match-level stats (available for completed/live games) ──
      const homeStats = statsMap(homeC.statistics);
      const awayStats = statsMap(awayC.statistics);

      // ── Kickoff ──
      const kickoffDate = new Date(comp.date || ev.date);
      const kickoff = `${String(kickoffDate.getUTCHours()).padStart(2,'0')}:${String(kickoffDate.getUTCMinutes()).padStart(2,'0')}`;
      const dateOnly = (comp.date || ev.date || '').slice(0, 10);

      // ── Venue ──
      const venue = comp.venue?.displayName || null;

      return {
        eventId:     ev.id,
        slug,
        date:        dateOnly,
        kickoff,
        kickoffISO: comp.date || ev.date || null,
        venue,
        isCompleted, isLive, isScheduled,
        statusText,
        home: {
          id:        homeTeam.id,
          name:      homeTeam.displayName || homeTeam.name || '',
          shortName: homeTeam.shortDisplayName || '',
          logo:      homeTeam.logos?.[0]?.href || homeTeam.logo || null,
          score:     homeScore,
          form:      parseFormStr(homeFormStr),
          record:    homeRecord,
          points:    homePoints,
          stats:     homeStats,
        },
        away: {
          id:        awayTeam.id,
          name:      awayTeam.displayName || awayTeam.name || '',
          shortName: awayTeam.shortDisplayName || '',
          logo:      awayTeam.logos?.[0]?.href || awayTeam.logo || null,
          score:     awayScore,
          form:      parseFormStr(awayFormStr),
          record:    awayRecord,
          points:    awayPoints,
          stats:     awayStats,
        },
      };
    });

    return cacheSet(sbCache, key, events, SB_TTL_MS);
  } catch (e) {
    console.warn(`  Scoreboard failed ${slug}/${dateStr}: ${e.response?.status || e.message}`);
    return [];
  }
}

// ─────────────────────────────────────────────────────────────
//  STEP 2: ESPN Summary per event
//  Parses: last-5 form details, full match stats, odds, standings, H2H
// ─────────────────────────────────────────────────────────────
const summaryCache = {};

async function fetchSummary(slug, eventId) {
  const key = `${slug}:${eventId}`;
  const cached = cacheGet(summaryCache, key);
  if (cached) return cached;
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${eventId}`;
    const r = await axios.get(url, { headers: HDRS, timeout: 14000 });
    return cacheSet(summaryCache, key, r.data || {}, SUMMARY_TTL_MS);
  } catch (e) {
    console.warn(`  Summary failed event ${eventId}: ${e.response?.status || e.message}`);
    return {};
  }
}

function parseSummary(raw, sbEvent) {
  if (!raw || !Object.keys(raw).length) return null;

  // ── Venue (richer than scoreboard) ──
  const venueObj = raw.gameInfo?.venue;
  const venue = venueObj
    ? [venueObj.fullName || venueObj.shortName, venueObj.address?.city].filter(Boolean).join(', ')
    : sbEvent.venue;

  // ── Odds from DraftKings ──
  // raw.odds[0] = DraftKings
  // raw.pickcenter[0] = also DraftKings with more detail
  let odds = null;
  const dk = raw.pickcenter?.[0] || raw.odds?.[0];
  if (dk) {
    // Moneyline from pickcenter: homeTeamOdds.moneyLine, awayTeamOdds.moneyLine, drawOdds.moneyLine
    const hML  = dk.homeTeamOdds?.moneyLine;
    const aML  = dk.awayTeamOdds?.moneyLine;
    const dML  = dk.drawOdds?.moneyLine;
    const ou   = dk.overUnder;      // e.g. 2.5
    const oOdds = dk.overOdds;     // e.g. -125
    const uOdds = dk.underOdds;    // e.g. 100

    odds = {
      homeWin:   mlToDecimal(hML),
      draw:      mlToDecimal(dML),
      awayWin:   mlToDecimal(aML),
      overUnder: safeFloat(ou),
      overOdds:  mlToDecimal(oOdds),
      underOdds: mlToDecimal(uOdds),
    };
    // Bookmaker prices carry a margin (the three implied probabilities
    // add up to ~105%). Normalise them so they sum to 100%.
    const fair = devig(odds.homeWin, odds.draw, odds.awayWin);
    if (fair) [odds.homeWinPct, odds.drawPct, odds.awayWinPct] = fair;
    if (!odds.homeWin && !odds.awayWin && !odds.overOdds) odds = null;
  }

  // ── Last-5 form with details (from boxscore.form[]) ──
  // boxscore.form[] = [{displayOrder:1, team:{id,displayName}, events:[]}]
  // events[]: { gameDate, score, homeTeamScore, awayTeamScore, gameResult, atVs, opponent:{displayName}, competitionName }
  const formSections = raw.boxscore?.form || [];

  function parseFormSection(teamId) {
    const section = formSections.find(s => String(s.team?.id) === String(teamId));
    if (!section) return null;
    const results = [], scored = [], conceded = [], details = [];
    for (const g of section.events || []) {
      const result = (g.gameResult || '').toUpperCase();
      const r = result === 'W' ? 'W' : result === 'L' ? 'L' : 'D';
      results.push(r);
      // atVs: "@" = playing away, "vs" = playing at home
      const isHome = g.atVs === 'vs';
      const myG    = safeInt(isHome ? g.homeTeamScore : g.awayTeamScore, -1);
      const oppG   = safeInt(isHome ? g.awayTeamScore : g.homeTeamScore, -1);
      if (myG  >= 0) scored.push(myG);
      if (oppG >= 0) conceded.push(oppG);
      details.push({
        date:        (g.gameDate || '').slice(0, 10),
        opponent:    g.opponent?.displayName || '',
        homeAway:    isHome ? 'home' : 'away',
        myScore:     myG,
        oppScore:    oppG,
        result:      r,
        score:       g.score || '',
        competition: g.competitionName || g.leagueName || '',
      });
    }
    // Compute avg goals from form
    const avgGF = scored.length   ? parseFloat((scored.reduce((a,b)=>a+b,0)   / scored.length).toFixed(2))   : null;
    const avgGA = conceded.length ? parseFloat((conceded.reduce((a,b)=>a+b,0) / conceded.length).toFixed(2)) : null;
    return { results, scored, conceded, details, avgGF, avgGA };
  }

  const homeForm = parseFormSection(sbEvent.home.id);
  const awayForm = parseFormSection(sbEvent.away.id);

  // ── Full match stats (from boxscore.teams[]) ──
  // boxscore.teams[]: [{homeAway:'home', team:{id}, statistics:[{name, displayValue}]}]
  const boxTeams = raw.boxscore?.teams || [];
  const homeBoxStats = statsMap(boxTeams.find(t => t.homeAway === 'home' || String(t.team?.id) === String(sbEvent.home.id))?.statistics);
  const awayBoxStats = statsMap(boxTeams.find(t => t.homeAway === 'away' || String(t.team?.id) === String(sbEvent.away.id))?.statistics);

  // ── H2H (from boxscore.headToHeadGames[]) ──
  // headToHeadGames[]: [{team:{id}, events:[{gameDate, score, homeTeamScore, awayTeamScore, gameResult, opponent}]}]
  let h2h = null;
  const h2hSections = raw.boxscore?.headToHeadGames || [];
  if (h2hSections.length > 0) {
    // Gather all games across both team views (deduplicate by score+date)
    const allGames = [];
    const seen = new Set();
    for (const section of h2hSections) {
      for (const g of section.events || []) {
        const key = `${g.gameDate?.slice(0,10)}|${g.score}`;
        if (!seen.has(key)) {
          seen.add(key);
          allGames.push(g);
        }
      }
    }
    allGames.sort((a, b) => new Date(b.gameDate) - new Date(a.gameDate));

    let homeWins = 0, draws = 0, awayWins = 0;
    const recent = [];
    for (const g of allGames) {
      // Figure out who is home/away in this H2H game
      const hId    = String(g.homeTeamId || '');
      const isHH   = hId === String(sbEvent.home.id); // home team in fixture is home in this game
      const hScore = safeInt(g.homeTeamScore, null);
      const aScore = safeInt(g.awayTeamScore, null);

      if (hScore != null && aScore != null) {
        if      (hScore > aScore) homeWins++;
        else if (hScore < aScore) awayWins++;
        else                       draws++;
      }

      if (recent.length < 5) {
        recent.push({
          date:      (g.gameDate || '').slice(0, 10),
          homeScore: hScore ?? '?',
          awayScore: aScore ?? '?',
          score:     g.score || '',
          competition: g.competitionName || '',
        });
      }
    }
    h2h = { totalMeetings: allGames.length, homeWins, draws, awayWins, recent };
  }

  // ── Standings (from standings.groups[0].standings.entries[]) ──
  let standings = null;
  const entries = raw.standings?.groups?.[0]?.standings?.entries;
  if (entries?.length) {
    standings = entries.map(e => {
      const sm = {};
      for (const s of e.stats || []) sm[s.abbreviation || s.name] = s.displayValue ?? s.value;
      return { name: e.team || '', link: e.link || '', id: e.id || '', stats: sm };
    });
  }

  // ── Key events (goals, cards) ──
  const keyEvents = (raw.keyEvents || [])
    .filter(e => e.scoringPlay || e.type?.type === 'yellow-card' || e.type?.type === 'red-card')
    .map(e => ({
      minute:    e.clock?.displayValue || '',
      type:      e.type?.type || '',
      text:      e.shortText || e.text || '',
      teamId:    e.team?.id || null,
      players:   (e.participants || []).map(p => p.athlete?.displayName || '').filter(Boolean),
      scoring:   e.scoringPlay || false,
    }));

  return {
    venue,
    odds,
    homeForm,
    awayForm,
    homeBoxStats,
    awayBoxStats,
    h2h,
    standings,
    keyEvents,
  };
}

// ─────────────────────────────────────────────────────────────
//  BUILD MATCH OBJECTS
// ─────────────────────────────────────────────────────────────
function buildMatch(sbEvent, leagueId, summaryData) {
  const { home, away } = sbEvent;
  const sd = summaryData;

  // Merge form: prefer summary (has full detail), fall back to scoreboard form string
  const homeFormResults = sd?.homeForm?.results?.length ? sd.homeForm.results : home.form;
  const awayFormResults = sd?.awayForm?.results?.length ? sd.awayForm.results : away.form;

  const computeStreak = form => {
    if (!form?.length) return null;
    const last = form[form.length - 1];
    let n = 0;
    for (let i = form.length - 1; i >= 0 && form[i] === last; i--) n++;
    return `${last}${n}`;
  };

  // ── Probabilities and prices ───────────────────────────────
  //  Every value is either taken from a bookmaker price or derived
  //  from real form data. Anything we can't support stays null, and
  //  the parlay engine skips it. (Earlier versions filled gaps with
  //  fixed defaults, so matches with no data still produced picks.)
  const probs   = { homeWin: null, draw: null, awayWin: null, dcHome: null, dcAway: null, over15: null, over25: null };
  const decOdds = { homeWin: null, draw: null, awayWin: null, dcHome: null, dcAway: null, over15: null, over25: null };
  const estimated = {};   // market → true when the price is our estimate, not a quote

  const o = sd?.odds;
  if (o?.homeWinPct != null) {
    probs.homeWin = o.homeWinPct;
    probs.draw    = o.drawPct;
    probs.awayWin = o.awayWinPct;
    probs.dcHome  = parseFloat((o.homeWinPct + o.drawPct).toFixed(1));
    probs.dcAway  = parseFloat((o.awayWinPct + o.drawPct).toFixed(1));
    decOdds.homeWin = o.homeWin;
    decOdds.draw    = o.draw;
    decOdds.awayWin = o.awayWin;
    // DraftKings doesn't quote double chance, so price it from 1X2
    decOdds.dcHome  = estPrice(probs.dcHome);
    decOdds.dcAway  = estPrice(probs.dcAway);
    estimated.dcHome = estimated.dcAway = true;
  }

  // Over 2.5: use the bookmaker line when it's exactly 2.5
  if (o?.overUnder === 2.5 && o.overOdds) {
    const ou = devig(o.overOdds, o.underOdds);
    probs.over25   = ou ? ou[0] : parseFloat((100 / o.overOdds).toFixed(1));
    decOdds.over25 = o.overOdds;
  }

  // Otherwise model goal markets from recent scoring (Poisson)
  const xg = expectedGoals(sd?.homeForm, sd?.awayForm);
  if (xg != null) {
    probs.over15   = parseFloat((poissonAtLeast(xg, 2) * 100).toFixed(1));
    decOdds.over15 = estPrice(probs.over15);
    estimated.over15 = true;
    if (probs.over25 == null) {
      probs.over25   = parseFloat((poissonAtLeast(xg, 3) * 100).toFixed(1));
      decOdds.over25 = estPrice(probs.over25);
      estimated.over25 = true;
    }
  }

  // Build team stat objects
  const makeTeamStats = (sbTeam, formData, boxStats, role) => ({
    teamName:     sbTeam.name,
    teamLogo:     sbTeam.logo,
    source:       'espn',
    // ── Form ──
    last5Results:      formData?.results    || sbTeam.form || [],
    currentStreak:     computeStreak(formData?.results || sbTeam.form),
    last5GoalsScored:  formData?.scored     || [],
    last5GoalsConceded:formData?.conceded   || [],
    last5Details:      formData?.details    || [],
    avgGoalsScored:    formData?.avgGF      ?? null,
    avgGoalsConceded:  formData?.avgGA      ?? null,
    // ── Record ──
    seasonRecord: sbTeam.record ? { ...sbTeam.record, gp: sbTeam.record.w + sbTeam.record.d + sbTeam.record.l } : null,
    points:       sbTeam.points,
    // ── Match stats (possession, shots, etc.) ──
    // From boxscore.teams[].statistics[] — available for completed/live matches
    possession:   safeFloat(boxStats?.possessionPct) || null,
    shots:        boxStats?.totalShots      ? safeInt(boxStats.totalShots)      : null,
    shotsOnTarget:boxStats?.shotsOnTarget   ? safeInt(boxStats.shotsOnTarget)   : null,
    corners:      boxStats?.wonCorners      ? safeInt(boxStats.wonCorners)      : null,
    fouls:        boxStats?.foulsCommitted  ? safeInt(boxStats.foulsCommitted)  : null,
    yellowCards:  boxStats?.yellowCards     ? safeInt(boxStats.yellowCards)     : null,
    redCards:     boxStats?.redCards        ? safeInt(boxStats.redCards)        : null,
    saves:        boxStats?.saves           ? safeInt(boxStats.saves)           : null,
    offsides:     boxStats?.offsides        ? safeInt(boxStats.offsides)        : null,
    passes:       boxStats?.accuratePasses  ? `${boxStats.accuratePasses}/${boxStats.totalPasses||'?'}` : null,
    passAccuracy: boxStats?.passPct         ? `${Math.round(safeFloat(boxStats.passPct)*100)}%` : null,
    tackles:      boxStats?.effectiveTackles ? safeInt(boxStats.effectiveTackles) : null,
    interceptions:boxStats?.interceptions   ? safeInt(boxStats.interceptions)  : null,
    clearances:   boxStats?.effectiveClearance ? safeInt(boxStats.effectiveClearance) : null,
    blockedShots: boxStats?.blockedShots    ? safeInt(boxStats.blockedShots)    : null,
  });

  return {
    id:         sbEvent.eventId,
    eventId:    sbEvent.eventId,
    slug:       sbEvent.slug,
    leagueId,
    league:     LEAGUES[leagueId]?.name || '',
    leagueFlag: LEAGUES[leagueId]?.flag || '',
    date:       sbEvent.date,
    kickoff:    sbEvent.kickoff,
    venue:      sd?.venue || sbEvent.venue,
    isCompleted: sbEvent.isCompleted,
    isLive:      sbEvent.isLive,
    isScheduled: sbEvent.isScheduled,
    statusText:  sbEvent.statusText,
    kickoffISO:  sbEvent.kickoffISO,
    home:        sbEvent.home.name,
    away:        sbEvent.away.name,
    homeId:      sbEvent.home.id,
    awayId:      sbEvent.away.id,
    homeScore:   sbEvent.home.score,
    awayScore:   sbEvent.away.score,
    homeTeamStats: makeTeamStats(sbEvent.home, sd?.homeForm, sd?.homeBoxStats, 'home'),
    awayTeamStats: makeTeamStats(sbEvent.away, sd?.awayForm, sd?.awayBoxStats, 'away'),
    h2h:        sd?.h2h     || null,
    standings:  sd?.standings || null,
    keyEvents:  sd?.keyEvents || [],
    probs,
    odds:       decOdds,
    oddsEstimated: estimated,
    expectedGoals: xg != null ? parseFloat(xg.toFixed(2)) : null,
    hasBookOdds: !!o,
    rawOdds:    sd?.odds     || null,
    espnOk:     !!sd,
    source:     '📊 ESPN',
  };
}

// ─────────────────────────────────────────────────────────────
//  RECOMMENDATIONS
// ─────────────────────────────────────────────────────────────
function buildRecs(m) {
  const p = m.probs, o = m.odds;
  const hS = m.homeTeamStats, aS = m.awayTeamStats;
  const recs = [];

  // market = key into m.probs / m.odds / m.oddsEstimated
  const add = (type, market, label, reasons) => {
    const prob = p[market], odd = o[market];
    if (odd == null || prob == null) return;
    recs.push({ type, label, confidence: Math.min(95, Math.round(prob)), odds: odd, prob,
                estimated: !!m.oddsEstimated?.[market], reasons: reasons || [] });
  };

  const hR = [
    hS?.last5Results?.length    ? `Last ${hS.last5Results.length}: ${hS.last5Results.join('')}` : null,
    hS?.seasonRecord            ? `Record: ${hS.seasonRecord.w}W-${hS.seasonRecord.d}D-${hS.seasonRecord.l}L` : null,
    hS?.avgGoalsScored != null  ? `Scores avg ${Number(hS.avgGoalsScored).toFixed(1)}/game` : null,
  ].filter(Boolean);

  const aR = [
    aS?.last5Results?.length    ? `Last ${aS.last5Results.length}: ${aS.last5Results.join('')}` : null,
    aS?.seasonRecord            ? `Record: ${aS.seasonRecord.w}W-${aS.seasonRecord.d}D-${aS.seasonRecord.l}L` : null,
    aS?.avgGoalsScored != null  ? `Scores avg ${Number(aS.avgGoalsScored).toFixed(1)}/game` : null,
  ].filter(Boolean);

  const gR = [
    hS?.avgGoalsScored != null && aS?.avgGoalsScored != null
      ? `Combined avg ${(Number(hS.avgGoalsScored) + Number(aS.avgGoalsScored)).toFixed(1)} goals/game` : null,
  ].filter(Boolean);

  const xgR = m.expectedGoals != null ? [`Model expects ${m.expectedGoals} goals`, ...gR] : gR;
  if (p.homeWin >= 55) add('home_win', 'homeWin', `${m.home} Win`,     hR);
  if (p.awayWin >= 55) add('away_win', 'awayWin', `${m.away} Win`,     aR);
  if (p.over25  >= 55) add('over25',   'over25',  'Over 2.5 Goals',    xgR);
  if (p.over15  >= 75) add('over15',   'over15',  'Over 1.5 Goals',    xgR);
  if (p.dcHome  >= 70) add('dc_home',  'dcHome',  `${m.home} or Draw`, hR);
  if (p.dcAway  >= 70) add('dc_away',  'dcAway',  `${m.away} or Draw`, aR);
  return recs.sort((a, b) => b.confidence - a.confidence);
}

function buildParlays(matches) {
  const q = matches
    .filter(m => m.recs?.length && !m.isCompleted)
    .map(m => ({ m, rec: m.recs[0] }))
    .filter(x => x.rec.confidence >= 60)
    .sort((a, b) => b.rec.confidence - a.rec.confidence);

  const make = (legs, type) => {
    const avgConf = legs.reduce((s, { rec }) => s + rec.confidence, 0) / legs.length;
    return {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      legCount: legs.length, type,
      riskLevel: avgConf >= 75 ? 'Low' : avgConf >= 65 ? 'Medium' : 'High',
      combinedOdds:       +legs.reduce((a, { rec }) => a * (rec.odds || 1), 1).toFixed(2),
      impliedProbability: +(legs.reduce((a, { rec }) => a * (rec.confidence / 100), 1) * 100).toFixed(1),
      legs: legs.map(({ m, rec }) => ({
        matchId: m.id, home: m.home, away: m.away, leagueFlag: m.leagueFlag,
        betType: rec.type, label: rec.label, confidence: rec.confidence, odds: rec.odds, date: m.date,
      })),
    };
  };

  const parlays = [];
  if (q.length >= 2) parlays.push(make(q.slice(0, 2), 'double'));
  if (q.length >= 3) parlays.push(make(q.slice(0, 3), 'treble'));
  if (q.length >= 4) parlays.push(make(q.slice(0, 4), 'accumulator'));
  return parlays;
}

// ─────────────────────────────────────────────────────────────
//  MAIN ROUTE
// ─────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────
//  SPORTYBET SHARE-LINK PARSER
//
//  SportyBet share links look like:
//    https://www.sportybet.com/?shareCode=3Q5NNW&c=zm
//
//  Their frontend is a React SPA — fetching the HTML gives us
//  only the app shell. We instead try the internal API endpoints
//  the SPA itself calls when it sees the shareCode param.
//
//  Strategy order:
//    1. Known REST patterns (most reliable if correct)
//    2. HTML page + embedded JSON extraction (Next.js / SSR fallback)
// ─────────────────────────────────────────────────────────────
const SBHDRS = {
  'User-Agent':      'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
  'Accept':          'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'Origin':          'https://www.sportybet.com',
};

// Parse whatever shape SportyBet returns into our standard shape
function parseSBData(raw, shareCode) {
  if (!raw || typeof raw !== 'object') return null;

  // Unwrap common wrapper fields
  const root = raw.data ?? raw.betDetails ?? raw.betInfo ?? raw.bet ??
               raw.result ?? raw.betSlip ?? raw;

  // Find the array of selections under various field names
  const rawSels = (Array.isArray(root) ? root :
    root.bets ?? root.selections ?? root.outcomes ??
    root.events ?? root.fixtures ?? root.legs ?? []);

  const selections = (Array.isArray(rawSels) ? rawSels : []).map(s => {
    const home   = s.homeTeam?.name ?? s.home?.name  ?? s.homeName  ?? s.homeTeam  ?? '';
    const away   = s.awayTeam?.name ?? s.away?.name  ?? s.awayName  ?? s.awayTeam  ?? '';
    const market = s.marketType?.name ?? s.market?.name ?? s.marketName ?? s.betType ?? s.type ?? '';
    const pick   = s.outcomeName ?? s.outcome?.name ?? s.selection ?? s.pick ?? s.result ?? s.betOption ?? '';
    const odds   = safeFloat(s.odds ?? s.price ?? s.oddsValue ?? 1);
    return { home, away, market, pick, odds };
  }).filter(s => s.home || s.away || s.pick);

  const totalOdds = safeFloat(root.totalOdds ?? root.odds ?? root.combinedOdds ?? root.price ?? null);
  const stake     = safeFloat(root.stake ?? root.amount ?? root.betAmount ?? null);
  const rawStatus = String(root.status ?? root.betStatus ?? root.state ?? 'Pending').toLowerCase();
  const result    = rawStatus.includes('win') ? 'Win' : rawStatus.includes('lose') || rawStatus.includes('lost') || rawStatus.includes('fail') ? 'Loss' : 'Pending';
  const rawDate   = String(root.createTime ?? root.createdAt ?? root.date ?? root.betDate ?? '');
  const date      = rawDate.slice(0, 10) || new Date().toISOString().slice(0, 10);

  // Format selections as pipe-separated string for the LogPage form
  const selText = selections.map(s => {
    const match = (s.home && s.away) ? `${s.home} vs ${s.away}` : '';
    return [match, s.pick, s.market].filter(Boolean).join(' — ');
  }).join(' | ');

  const legCount = selections.length;
  const description = root.name ?? root.description ?? root.betName ??
    (legCount > 0 ? `${legCount}-Leg Parlay` : 'SportyBet Parlay');

  return { shareCode, description, selections: selText, totalOdds, stake, date, result, legCount, rawSelections: selections };
}

// Extract JSON data embedded in HTML (Next.js __NEXT_DATA__, window.__INITIAL_STATE__, etc.)
function parseSBHtml(html, shareCode) {
  const patterns = [
    // Next.js SSR data
    /<script id="__NEXT_DATA__"[^>]*>(\{[\s\S]+?\})<\/script>/,
    // Generic initial state
    /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]+?\})(?:;\s*<\/script>|;?\s*window\.)/,
    // Nuxt / Vue SSR
    /window\.__NUXT__\s*=\s*(\([\s\S]+?\))\s*;?\s*<\/script>/,
  ];

  for (const re of patterns) {
    const m = html.match(re);
    if (!m) continue;
    try {
      const data = JSON.parse(m[1]);
      // Walk the object looking for bet-shaped data
      const betData = data?.props?.pageProps ?? data?.state?.bet ?? data;
      const parsed  = parseSBData(betData, shareCode);
      if (parsed && (parsed.rawSelections.length > 0 || parsed.totalOdds)) return parsed;
    } catch {}
  }

  // og:description deliberately NOT used — SportyBet puts marketing copy there
  // ("Come join me, let's make it count!"), never actual bet data.
  // Real bet text is handled by the /api/sportybet/parse-text endpoint.
  return null;
}

app.get('/api/sportybet/parse', async (req, res) => {
  const { url: shareUrl } = req.query;
  if (!shareUrl) return res.status(400).json({ error: 'url query param required' });

  let shareCode, country;
  try {
    const u  = new URL(shareUrl);
    shareCode = u.searchParams.get('shareCode');
    country   = u.searchParams.get('c') || 'zm';
  } catch {
    return res.status(400).json({ error: 'Invalid URL — paste the full SportyBet share link.' });
  }

  if (!shareCode) return res.status(400).json({ error: 'No shareCode found in URL. Link should look like: https://www.sportybet.com/?shareCode=ABC123&c=zm' });

  console.log(`\n📱 SportyBet parse: code=${shareCode} country=${country}`);
  const hdrs = { ...SBHDRS, Referer: `https://www.sportybet.com/?shareCode=${shareCode}&c=${country}` };

  // ── Strategy 1: REST API endpoints ────────────────────────
  const apis = [
    `https://www.sportybet.com/api/v2/account/bet/share/${shareCode}?tc=${country}`,
    `https://www.sportybet.com/api/v2/account/bet/share?shareCode=${shareCode}&tc=${country}`,
    `https://www.sportybet.com/api/v1/account/bet/share?shareCode=${shareCode}&country=${country}`,
    `https://www.sportybet.com/bff/v2/account/bet/share?shareCode=${shareCode}&country=${country}`,
    `https://www.sportybet.com/api/v2/account/betslip/share/${shareCode}?tc=${country}`,
    `https://www.sportybet.com/api/v2/common/bet/share?shareCode=${shareCode}&tc=${country}`,
  ];

  for (const url of apis) {
    try {
      const r = await axios.get(url, { headers: hdrs, timeout: 10000 });
      console.log(`  API hit ${url} → ${r.status}`);
      const parsed = parseSBData(r.data, shareCode);
      if (parsed && (parsed.rawSelections.length > 0 || parsed.totalOdds)) {
        console.log(`  ✅ Parsed via API: ${parsed.description}, ${parsed.legCount} legs`);
        return res.json({ ok: true, source: 'api', ...parsed });
      }
    } catch (e) {
      console.warn(`  ✗ ${url.split('/').slice(-2).join('/')}: ${e.response?.status ?? e.message}`);
    }
  }

  // ── Strategy 2: HTML page + embedded JSON ─────────────────
  try {
    const r = await axios.get(shareUrl, {
      headers: { ...hdrs, Accept: 'text/html,application/xhtml+xml,*/*;q=0.9' },
      timeout: 15000,
    });
    const html   = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    const parsed = parseSBHtml(html, shareCode);
    if (parsed) {
      console.log(`  ✅ Parsed from HTML: ${parsed.description}`);
      return res.json({ ok: true, source: 'html', ...parsed });
    }
  } catch (e) {
    console.warn(`  ✗ HTML fetch: ${e.message}`);
  }

  // ── Nothing worked ─────────────────────────────────────────
  console.warn(`  ✗ All strategies failed for ${shareCode}`);
  return res.status(422).json({
    ok: false,
    shareCode,
    error: `Couldn't auto-fetch bet details (SportyBet's share page is a JavaScript app — the server can't run it).`,
    hint: 'Use the "Paste bet text" option below: open the link in your browser, copy all the visible bet text, then paste it.',
  });
});

// ─────────────────────────────────────────────────────────────
//  parseBetText  — reads the exact format SportyBet shows when
//  you open a share link in your browser and copy all the text.
//
//  Format confirmed from real ticket:
//
//    Total Stake : 100.00
//    Total Odds : 4.07
//    Booking Code: 3Q5NNW
//    1
//    11/04 18:30Game ID: 18987
//    Not Started
//    FC St. Pauli
//    Bayern Munich
//    --
//    Pick
//    Away @1.41
//    Market
//    1X2
//    Result
//    --
//    2
//    ...
// ─────────────────────────────────────────────────────────────
function parseBetText(rawText) {
  const lines = rawText
    .split(/[\n\r]+/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  // ── Header: scan every line for totals ───────────────────────
  let totalOdds = null, stake = null, result = 'Pending', bookingCode = null;

  for (const line of lines) {
    const om = line.match(/total\s+odds\s*[:]\s*([0-9]+\.?[0-9]*)/i);
    if (om) { totalOdds = parseFloat(om[1]); continue; }

    const sm = line.match(/total\s+stake\s*[:]\s*([0-9]+\.?[0-9]*)/i);
    if (sm) { stake = parseFloat(sm[1]); continue; }

    const cm = line.match(/booking\s+code\s*[:]\s*(\w+)/i);
    if (cm) { bookingCode = cm[1]; continue; }

    // Win/Loss from status line if the ticket is settled
    if (/\bwon\b/i.test(line) && !/^(max|total|not)/i.test(line)) result = 'Win';
    if (/\blost\b|\blose\b/i.test(line)) result = 'Loss';
  }

  // ── Leg blocks ───────────────────────────────────────────────
  // Each leg starts with a line that is just a number (1, 2, 3 …)
  const selections = [];
  let firstDate = null;

  for (let i = 0; i < lines.length; i++) {
    // Detect leg-number line: contains only 1-2 digits
    if (!/^[0-9]{1,2}$/.test(lines[i])) continue;

    let j = i + 1;

    // ── Line after leg number: "11/04 18:30Game ID: 18987" ────
    // Split on "Game ID" — everything before it is the date/time.
    let legDate = firstDate;
    if (j < lines.length) {
      const dateTimePart = lines[j].split(/Game\s+ID/i)[0].trim();
      // dateTimePart: "11/04 18:30"
      const dm = dateTimePart.match(/^(\d{2})\/(\d{2})/);
      if (dm) {
        const day = dm[1], month = dm[2];
        const year = new Date().getFullYear();
        legDate = `${year}-${month}-${day}`;
        if (!firstDate) firstDate = legDate;
      }
      j++;
    }

    // ── Status line: "Not Started", "Live", "FT", etc. ────────
    if (j < lines.length && /not\s+started|live|ft\b|finished|half\s+time/i.test(lines[j])) j++;

    // ── Home team ─────────────────────────────────────────────
    let home = '';
    if (j < lines.length && !isLabel(lines[j])) { home = lines[j]; j++; }

    // ── Away team ─────────────────────────────────────────────
    let away = '';
    if (j < lines.length && !isLabel(lines[j]) && lines[j] !== '--') { away = lines[j]; j++; }

    // ── Skip "--" separator ────────────────────────────────────
    if (j < lines.length && lines[j] === '--') j++;

    // ── "Pick" label ──────────────────────────────────────────
    if (j < lines.length && /^pick$/i.test(lines[j])) j++;

    // ── Pick value: "Away @1.41" or "Home or Draw @1.32" ──────
    let pick = '', pickOdds = null;
    if (j < lines.length) {
      const pm = lines[j].match(/^(.+?)\s*@\s*([0-9]+\.[0-9]+)\s*[✓✗✔]?$/);
      if (pm) {
        pick     = pm[1].trim();
        pickOdds = parseFloat(pm[2]);
        j++;
      }
    }

    // ── "Market" label ────────────────────────────────────────
    if (j < lines.length && /^market$/i.test(lines[j])) j++;

    // ── Market value: "1X2", "Double Chance", "Over/Under" ────
    let market = '';
    if (j < lines.length && !isLabel(lines[j]) && lines[j] !== '--') {
      market = lines[j]; j++;
    }

    // ── "Result" label + value (skip both) ────────────────────
    if (j < lines.length && /^result$/i.test(lines[j])) j++;
    if (j < lines.length && (lines[j] === '--' || /^\d+:\d+$/.test(lines[j]))) {
      const resVal = lines[j];
      if (/^\d+:\d+$/.test(resVal)) {
        // Has a real score — update leg-level result tracking if needed
      }
      j++;
    }

    if (home && away) {
      selections.push({ home, away, pick, market, odds: pickOdds, date: legDate });
    }
  }

  // ── Build the pipe-separated selections string ────────────────
  const selText = selections.map(s =>
    [`${s.home} vs ${s.away}`, s.pick, s.market].filter(Boolean).join(' — ')
  ).join(' | ');

  return {
    selections,
    selText,
    totalOdds,
    stake,
    date: firstDate || new Date().toLocaleDateString('en-CA'),
    result,
    bookingCode,
  };
}

// Label lines that signal a field name, not a value
function isLabel(line) {
  return /^(pick|market|result|sportybet|betslip|not\s+started|live|game\s+id|booking)$/i.test(line)
      || /^(total\s+stake|total\s+odds|max\s+bonus|pot\.\s+win|total\s+return)/i.test(line);
}



app.post('/api/sportybet/parse-text', (req, res) => {
  const { text } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ error: 'text is required' });

  const r = parseBetText(text);

  if (r.selections.length === 0 && !r.totalOdds) {
    return res.status(422).json({
      ok: false,
      error: 'Could not find bet selections in the pasted text.',
      hint: 'Make sure to copy all the text from the SportyBet share page, including the match names and picks.',
    });
  }

  const legCount = r.selections.length;
  return res.json({
    ok:          true,
    source:      'text',
    description: legCount > 0 ? `${legCount}-Leg Parlay` : 'SportyBet Parlay',
    selections:  r.selText,
    totalOdds:   r.totalOdds,
    stake:       r.stake,
    date:        r.date,
    result:      r.result,
    legCount,
    rawSelections: r.selections,
  });
});





app.get('/api/health', (_, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// Clear all in-memory caches so the next Analyze fetches fresh ESPN data.
// Useful when matches have changed status (scheduled → live → completed).
app.post('/api/cache/clear', (_, res) => {
  const sbCount      = Object.keys(sbCache).length;
  const sumCount     = Object.keys(summaryCache).length;
  for (const k of Object.keys(sbCache))      delete sbCache[k];
  for (const k of Object.keys(summaryCache)) delete summaryCache[k];
  console.log(`🗑️  Cache cleared: ${sbCount} scoreboard + ${sumCount} summary entries`);
  res.json({ cleared: true, sbCount, sumCount });
});

app.get('/api/matches', async (req, res) => {
  const { startDate, endDate, league = 'ALL' } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  if (!ISO.test(startDate) || !ISO.test(endDate)) {
    return res.status(400).json({ error: 'Dates must be YYYY-MM-DD' });
  }
  if (league !== 'ALL' && !LEAGUES[league]) {
    return res.status(400).json({ error: `Unknown league "${league}"` });
  }
  const spanDays = (new Date(endDate) - new Date(startDate)) / 86400000;
  if (spanDays < 0)  return res.status(400).json({ error: 'endDate is before startDate' });
  if (spanDays > MAX_RANGE_DAYS - 1) {
    return res.status(400).json({ error: `Pick a range of ${MAX_RANGE_DAYS} days or fewer` });
  }

  try {
    console.log(`\n📡 Fetching ${startDate} → ${endDate} | league: ${league}`);

    // Determine which leagues to fetch
    const leagueKeys = league === 'ALL' ? Object.keys(LEAGUES) : [league];
    const allMatches = [];

    // For each date in range, for each league, fetch scoreboard
    const dates = [];
    for (let d = new Date(startDate); d <= new Date(endDate); d.setDate(d.getDate() + 1)) {
      dates.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
    }

    const sbJobs = leagueKeys.flatMap(lid => dates.map(ds => ({ lid, ds })));
    const scoreboardResults = await mapLimit(sbJobs, ESPN_CONCURRENCY, ({ lid, ds }) =>
      fetchScoreboard(LEAGUES[lid].slug, ds).then(evs => ({ lid, evs }))
    );

    // Collect all events — deduplicate by eventId and filter to user's date range.
    // Dedup is necessary because the ±1 day scoreboard window can return the same
    // event from multiple league/date fetch calls.
    const seenEventIds = new Set();
    for (const { lid, evs } of scoreboardResults) {
      for (const ev of evs) {
        if (seenEventIds.has(ev.eventId)) continue;
        seenEventIds.add(ev.eventId);
        // Only include matches that fall within the user's requested date range
        if (ev.date >= startDate && ev.date <= endDate) {
          allMatches.push({ sbEvent: ev, leagueId: lid });
        }
      }
    }

    console.log(`ESPN scoreboard total: ${allMatches.length} fixtures`);

    // Fetch summaries in parallel for all events
    const summaryResults = await mapLimit(allMatches, ESPN_CONCURRENCY, ({ sbEvent }) =>
      fetchSummary(sbEvent.slug, sbEvent.eventId).then(raw => parseSummary(raw, sbEvent))
    );

    // Build full match objects
    const matches = allMatches.map(({ sbEvent, leagueId }, i) =>
      buildMatch(sbEvent, leagueId, summaryResults[i])
    );

    // Sort: live first, then scheduled, then completed
    matches.sort((a, b) => {
      const order = m => m.isLive ? 0 : m.isScheduled ? 1 : 2;
      return order(a) - order(b) || a.kickoff.localeCompare(b.kickoff);
    });

    // Build recommendations and parlays
    for (const m of matches) m.recs = buildRecs(m);
    const parlays = buildParlays(matches);

    const espnCount = matches.filter(m => m.espnOk).length;
    console.log(`✅ ${matches.length} matches (${espnCount} with ESPN data)`);

    // Let Vercel's CDN serve identical requests for a minute, and keep
    // serving the last copy while it refreshes in the background.
    res.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    res.json({
      matches,
      parlays,
      meta: {
        total:     matches.length,
        live:      matches.filter(m => m.isLive).length,
        scheduled: matches.filter(m => m.isScheduled).length,
        completed: matches.filter(m => m.isCompleted).length,
        espnCount,
      },
    });

  } catch (err) {
    console.error('Route error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Debug routes — inspect raw data
app.get('/api/debug/scoreboard/:slug', async (req, res) => {
  const ds = (req.query.date || new Date().toISOString().slice(0,10)).replace(/-/g,'');
  try { res.json(await fetchScoreboard(req.params.slug, ds)); } catch(e) { res.status(500).json({ error:e.message }); }
});
app.get('/api/debug/summary/:slug/:eventId', async (req, res) => {
  try { res.json(await fetchSummary(req.params.slug, req.params.eventId)); } catch(e) { res.status(500).json({ error:e.message }); }
});
app.get('/api/debug/parsed/:slug/:eventId', async (req, res) => {
  try {
    const raw  = await fetchSummary(req.params.slug, req.params.eventId);
    const sbEvs = await fetchScoreboard(req.params.slug, (req.query.date||new Date().toISOString().slice(0,10)).replace(/-/g,''));
    const sb   = sbEvs.find(e => String(e.eventId) === req.params.eventId);
    res.json(parseSummary(raw, sb || {}));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

module.exports = app;
