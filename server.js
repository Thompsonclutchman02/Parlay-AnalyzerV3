// ─────────────────────────────────────────────────────────────
//  Parlay Analyzer – Server
//
//  ESPN data strategy (based on actual API structure):
//
//  Step 1: Scoreboard  →  event IDs + team IDs + W/D/L records
//    GET site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={YYYYMMDD}
//    competitors[].records[] = [{type:"total",summary:"7-8-16"},{type:"home",...},{type:"away",...}]
//
//  Step 2: Team schedule (all comps)  →  real last-5 form + scores
//    GET site.api.espn.com/apis/site/v2/sports/soccer/all/teams/{teamId}/schedule
//    events[].competitions[0].competitors[{score,winner,homeAway}]
//    events[].competitions[0].status.type.completed === true
//
//  Step 3: Summary per event  →  predictor (win prob), standings, venue
//    GET site.api.espn.com/apis/site/v2/sports/soccer/{slug}/summary?event={eventId}
// ─────────────────────────────────────────────────────────────

const express = require('express');
const cors    = require('cors');
const axios   = require('axios');
const cheerio = require('cheerio');

const app  = express();
const PORT = 3001;

app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

// ── League map ────────────────────────────────────────────────
const LEAGUE_MAP = {
  PL:  { fotmobId: 47, name: 'Premier League',  flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', forebetSlug: 'england/premier-league', espnSlug: 'eng.1' },
  UCL: { fotmobId: 42, name: 'Champions League', flag: '🇪🇺', forebetSlug: 'europe/champions-league', espnSlug: 'uefa.champions' },
  UEL: { fotmobId: 73, name: 'Europa League',    flag: '🇪🇺', forebetSlug: 'europe/europa-league',    espnSlug: 'uefa.europa' },
  LL:  { fotmobId: 87, name: 'La Liga',          flag: '🇪🇸', forebetSlug: 'spain/la-liga',           espnSlug: 'esp.1' },
  BL:  { fotmobId: 54, name: 'Bundesliga',       flag: '🇩🇪', forebetSlug: 'germany/bundesliga',      espnSlug: 'ger.1' },
  L1:  { fotmobId: 53, name: 'Ligue 1',          flag: '🇫🇷', forebetSlug: 'france/ligue-1',          espnSlug: 'fra.1' },
  SA:  { fotmobId: 55, name: 'Serie A',          flag: '🇮🇹', forebetSlug: 'italy/serie-a',           espnSlug: 'ita.1' },
  INT: { fotmobId: 73, name: 'International',    flag: '🌍',  forebetSlug: null, espnSlug: null },
};

const HDRS = {
  'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
  'Accept':          'application/json, */*',
  'Accept-Language': 'en-US,en;q=0.9',
};

// ── Helpers ───────────────────────────────────────────────────
const safeInt   = (v, fb = 0)    => { const n = parseInt(v, 10);  return isNaN(n) ? fb : n; };
const safeFloat = (v, fb = null) => { const n = parseFloat(v);    return isNaN(n) ? fb : n; };
const norm      = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function teamMatch(a, b) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const len = Math.min(na.length, nb.length, 7);
  if (len >= 4 && na.slice(0, len) === nb.slice(0, len)) return true;
  if (na.length >= 5 && nb.includes(na.slice(0, 5))) return true;
  if (nb.length >= 5 && na.includes(nb.slice(0, 5))) return true;
  return false;
}

// Parse "W-D-L" summary string → {w, d, l}
// Soccer format: "7-8-16" = 7 wins, 8 draws, 16 losses
function parseWDL(summary) {
  if (!summary) return null;
  const parts = String(summary).split('-').map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return null;
  return { w: parts[0], d: parts[1], l: parts[2] };
}

// Extract records by type from ESPN records array
// types: "total" (or "overall"), "home", "away"
function getRecord(records, type) {
  if (!records?.length) return null;
  const aliases = {
    total:   ['total', 'overall', 'All Splits'],
    home:    ['home', 'Home'],
    away:    ['away', 'Away'],
  };
  const keys = aliases[type] || [type];
  const rec = records.find(r =>
    keys.some(k => r.type?.toLowerCase() === k.toLowerCase() || r.name?.toLowerCase() === k.toLowerCase())
  );
  return parseWDL(rec?.summary);
}

function computeStreak(form) {
  if (!form?.length) return null;
  const last = form[form.length - 1];
  let n = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === last; i--) n++;
  return `${last}${n}`;
}

// ─────────────────────────────────────────────────────────────
//  STEP 1: ESPN Scoreboard
//  Returns { normKey: { eventId, homeId, awayId, homeName, awayName,
//                       homeRecords, awayRecords, homeStats, awayStats } }
// ─────────────────────────────────────────────────────────────
const sbCache = {};

async function getScoreboard(espnSlug, dateStr) {
  const key = `${espnSlug}:${dateStr}`;
  if (sbCache[key]) return sbCache[key];
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard?dates=${dateStr}&limit=50`;
    const res = await axios.get(url, { headers: HDRS, timeout: 12000 });
    const map = {};
    for (const ev of res.data?.events || []) {
      const comp  = ev.competitions?.[0];
      if (!comp) continue;
      const homeC = comp.competitors?.find(c => c.homeAway === 'home');
      const awayC = comp.competitors?.find(c => c.homeAway === 'away');
      if (!homeC || !awayC) continue;

      const homeName = homeC.team?.displayName || homeC.team?.name || '';
      const awayName = awayC.team?.displayName || awayC.team?.name || '';
      const k = `${norm(homeName)}|${norm(awayName)}`;

      map[k] = {
        eventId:      ev.id,
        homeId:       String(homeC.team?.id || ''),
        awayId:       String(awayC.team?.id || ''),
        homeName,
        awayName,
        // Records already in scoreboard — no extra call needed
        homeRecords:  homeC.records || [],
        awayRecords:  awayC.records || [],
        // Points and table position sometimes here too
        homeStats:    homeC.statistics || [],
        awayStats:    awayC.statistics || [],
      };
    }
    sbCache[key] = map;
    console.log(`  Scoreboard ${espnSlug} ${dateStr}: ${Object.keys(map).length} events`);
    return map;
  } catch (e) {
    console.warn(`  Scoreboard failed (${espnSlug} ${dateStr}): ${e.message}`);
    return {};
  }
}

function findInScoreboard(home, away, sbMap) {
  const exact = `${norm(home)}|${norm(away)}`;
  if (sbMap[exact]) return sbMap[exact];
  for (const [k, v] of Object.entries(sbMap)) {
    const [kh, ka] = k.split('|');
    if (teamMatch(kh, home) && teamMatch(ka, away)) return v;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
//  STEP 2: Team Schedule (all competitions)
//  GET /soccer/all/teams/{teamId}/schedule
//  This gives us results from ALL comps (EPL + FA Cup etc.)
//  exactly like ESPN shows on the Statistics page
// ─────────────────────────────────────────────────────────────
const scheduleCache = {};

async function getTeamSchedule(teamId) {
  if (scheduleCache[teamId]) return scheduleCache[teamId];
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule`;
    const res = await axios.get(url, { headers: HDRS, timeout: 12000 });

    // Filter completed events only
    const allEvents = (res.data?.events || []).filter(e => {
      const status = e.competitions?.[0]?.status?.type;
      return status?.completed === true || status?.state === 'post';
    });

    // Sort by date ascending, take last 5
    allEvents.sort((a, b) => new Date(a.date) - new Date(b.date));
    const last5 = allEvents.slice(-5);

    const form           = [];
    const last5Scored    = [];
    const last5Conceded  = [];
    const last5Details   = []; // {date, opponent, homeAway, myScore, oppScore, competition}

    for (const ev of last5) {
      const comp = ev.competitions?.[0];
      if (!comp) continue;

      const ourC = comp.competitors?.find(c =>
        String(c.team?.id) === String(teamId) || String(c.uid || '').includes(`-${teamId}`)
      );
      const oppC = comp.competitors?.find(c =>
        String(c.team?.id) !== String(teamId) && !String(c.uid || '').includes(`-${teamId}`)
      );
      if (!ourC) continue;

      const myScore  = safeInt(ourC.score, -1);
      const oppScore = safeInt(oppC?.score, -1);

      if (myScore >= 0) last5Scored.push(myScore);
      if (oppScore >= 0) last5Conceded.push(oppScore);

      // Winner: if winner flag set use it; else compare scores
      let result;
      if (ourC.winner === true)       result = 'W';
      else if (oppC?.winner === true) result = 'L';
      else                            result = 'D';
      form.push(result);

      last5Details.push({
        date:        ev.date?.slice(0, 10) || '',
        opponent:    oppC?.team?.displayName || oppC?.team?.name || '',
        homeAway:    ourC.homeAway || 'home',
        myScore,
        oppScore,
        result,
        competition: ev.competitions?.[0]?.series?.title || ev.season?.slug?.replace(/-/g,' ') || '',
      });
    }

    // Also compute season totals from all completed events
    let w = 0, d = 0, l = 0, gf = 0, ga = 0;
    for (const ev of allEvents) {
      const comp = ev.competitions?.[0];
      const ourC = comp?.competitors?.find(c => String(c.team?.id) === String(teamId) || String(c.uid||'').includes(`-${teamId}`));
      const oppC = comp?.competitors?.find(c => String(c.team?.id) !== String(teamId) && !String(c.uid||'').includes(`-${teamId}`));
      if (!ourC) continue;
      const ms = safeInt(ourC.score, -1);
      const os = safeInt(oppC?.score, -1);
      if (ms >= 0) gf += ms;
      if (os >= 0) ga += os;
      if      (ourC.winner === true) w++;
      else if (oppC?.winner === true) l++;
      else                             d++;
    }

    const gp = w + d + l || 1;
    const result = {
      form, last5Scored, last5Conceded, last5Details,
      seasonFromSchedule: { w, d, l, gp, gf, ga,
        avgGF: parseFloat((gf/gp).toFixed(2)),
        avgGA: parseFloat((ga/gp).toFixed(2)),
      },
    };
    scheduleCache[teamId] = result;
    return result;
  } catch (e) {
    console.warn(`  Team schedule failed (teamId ${teamId}): ${e.message}`);
    return { form: [], last5Scored: [], last5Conceded: [], last5Details: [], seasonFromSchedule: null };
  }
}

// ─────────────────────────────────────────────────────────────
//  STEP 3: Event Summary
//  predictor (win probabilities), standings, venue, H2H
// ─────────────────────────────────────────────────────────────
const summaryCache = {};

async function getEventSummary(espnSlug, eventId) {
  const key = `${espnSlug}:${eventId}`;
  if (summaryCache[key]) return summaryCache[key];
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/summary?event=${eventId}`;
    const res = await axios.get(url, { headers: HDRS, timeout: 12000 });
    summaryCache[key] = res.data || {};
    return summaryCache[key];
  } catch (e) {
    console.warn(`  Summary failed (event ${eventId}): ${e.message}`);
    return {};
  }
}

function parseSummary(summary) {
  const out = { winProbability: null, standings: null, venue: null, h2h: null };
  if (!summary || !Object.keys(summary).length) return out;

  // Venue
  const venue = summary.gameInfo?.venue;
  if (venue) {
    out.venue = [venue.fullName || venue.name, venue.address?.city, venue.address?.country]
      .filter(Boolean).join(', ');
  }

  // Win probability from predictor
  const pred = summary.predictor;
  if (pred) {
    const hp = safeFloat(pred.homeTeam?.gameProjection);
    const ap = safeFloat(pred.awayTeam?.gameProjection);
    if (hp !== null && ap !== null) {
      out.winProbability = { home: hp, away: ap, draw: Math.max(0, 100 - hp - ap) };
    }
  }

  // Standings
  const entries = summary.standings?.groups?.[0]?.standings?.entries || [];
  if (entries.length) {
    out.standings = entries.slice(0, 8).map(e => {
      const statsMap = {};
      for (const s of e.stats || []) statsMap[s.abbreviation || s.shortDisplayName || s.name] = s.displayValue ?? s.value;
      return {
        name:  e.team?.displayName || e.team?.shortDisplayName || '',
        abbr:  e.team?.abbreviation || '',
        stats: statsMap,
      };
    });
  }

  // H2H
  const h2h = summary.headToHeadData || summary.headToHead;
  if (h2h) {
    out.h2h = {
      totalMeetings: safeInt(h2h.totalMeetings || h2h.totalGames, 0),
      homeWins:      safeInt(h2h.homeTeamWins  || h2h.homeWins,   0),
      draws:         safeInt(h2h.draws,                            0),
      awayWins:      safeInt(h2h.awayTeamWins  || h2h.awayWins,   0),
      recent: (h2h.matches || h2h.games || []).slice(0, 5).map(m => ({
        date:      m.date?.slice(0, 10) || '',
        homeScore: safeInt(m.homeScore, '-'),
        awayScore: safeInt(m.awayScore, '-'),
        winner:    m.winner || null,
      })),
    };
  }

  return out;
}

// ─────────────────────────────────────────────────────────────
//  BUILD homeTeamStats + awayTeamStats from all ESPN data
// ─────────────────────────────────────────────────────────────
function buildStats(sbEntry, scheduleData, role) {
  if (!sbEntry || !scheduleData) return null;

  const records  = role === 'home' ? sbEntry.homeRecords : sbEntry.awayRecords;
  const teamName = role === 'home' ? sbEntry.homeName    : sbEntry.awayName;

  // Records from scoreboard (most reliable, directly from ESPN)
  const totalRec = getRecord(records, 'total');
  const homeRec  = getRecord(records, 'home');
  const awayRec  = getRecord(records, 'away');

  // Points / table position from scoreboard statistics array
  const statsArr = role === 'home' ? sbEntry.homeStats : sbEntry.awayStats;
  let points = null, tablePos = null;
  for (const s of statsArr) {
    const name = (s.name || s.abbreviation || '').toLowerCase();
    if (['pts','points','leaguepoints'].includes(name)) points = safeInt(s.value, null);
    if (['rank','standing','pos','leaguerank'].includes(name)) tablePos = safeInt(s.value, null);
  }

  // Season record: prefer scoreboard record, fill gaps from schedule
  const sched = scheduleData.seasonFromSchedule;
  const gp    = totalRec ? (totalRec.w + totalRec.d + totalRec.l) : (sched?.gp || 1);

  // Goals average: from schedule (schedule has actual match scores)
  const avgGF = sched?.avgGF ?? null;
  const avgGA = sched?.avgGA ?? null;

  return {
    source:             'espn',
    teamName,
    // ─ form ─
    last5Results:       scheduleData.form           || [],
    currentStreak:      computeStreak(scheduleData.form || []),
    last5GoalsScored:   scheduleData.last5Scored    || [],
    last5GoalsConceded: scheduleData.last5Conceded  || [],
    last5Details:       scheduleData.last5Details   || [],
    // ─ season record (from scoreboard) ─
    seasonRecord:       totalRec ? { ...totalRec, gp, pts: points } : null,
    homeRecord:         homeRec,
    awayRecord:         awayRec,
    // ─ averages (from schedule) ─
    avgGoalsScored:     avgGF,
    avgGoalsConceded:   avgGA,
    homeAvgGoalsScored:   role === 'home' ? avgGF : null,
    homeAvgGoalsConceded: role === 'home' ? avgGA : null,
    awayAvgGoalsScored:   role === 'away' ? avgGF : null,
    awayAvgGoalsConceded: role === 'away' ? avgGA : null,
    homeWinsInRow: 0, winsInRow: 0,
    // ─ extras ─
    points,
    tablePosition: tablePos,
  };
}

// ─────────────────────────────────────────────────────────────
//  MAIN ESPN ENRICHMENT
// ─────────────────────────────────────────────────────────────
async function enrichWithESPN(matches) {
  // Group by slug+date for scoreboard batch
  const groups = {};
  for (const m of matches) {
    const slug = LEAGUE_MAP[m.leagueId]?.espnSlug;
    if (!slug) continue;
    const ds = m.date.replace(/-/g, '');
    const gk = `${slug}|${ds}`;
    (groups[gk] = groups[gk] || { slug, ds, matches: [] }).matches.push(m);
  }

  for (const { slug, ds, matches: gMatches } of Object.values(groups)) {
    console.log(`\n  ESPN → ${slug} / ${ds} (${gMatches.length} matches)`);

    // Step 1: Scoreboard
    const sbMap = await getScoreboard(slug, ds);

    // Pair each FotMob match to an ESPN event
    const pairs = gMatches.map(m => ({
      match:   m,
      sbEntry: findInScoreboard(m.home, m.away, sbMap),
    })).filter(p => p.sbEntry);

    console.log(`  Matched ${pairs.length}/${gMatches.length} via scoreboard`);

    // Step 2: Fetch team schedules for all unique team IDs (parallel)
    const allTeamIds = [...new Set(pairs.flatMap(p => [p.sbEntry.homeId, p.sbEntry.awayId].filter(Boolean)))];
    console.log(`  Fetching schedules for ${allTeamIds.length} teams...`);
    await Promise.all(allTeamIds.map(id => getTeamSchedule(id)));

    // Step 3: Fetch event summaries in parallel
    const eventIds = [...new Set(pairs.map(p => p.sbEntry.eventId))];
    console.log(`  Fetching ${eventIds.length} event summaries...`);
    await Promise.all(eventIds.map(id => getEventSummary(slug, id)));

    // Apply all data to each match
    for (const { match, sbEntry } of pairs) {
      const homeSchedule = scheduleCache[sbEntry.homeId] || null;
      const awaySchedule = scheduleCache[sbEntry.awayId] || null;
      const summary      = parseSummary(summaryCache[`${slug}:${sbEntry.eventId}`] || {});

      // Build homeTeamStats + awayTeamStats
      match.homeTeamStats = buildStats(sbEntry, homeSchedule, 'home');
      match.awayTeamStats = buildStats(sbEntry, awaySchedule, 'away');

      // Season record display blocks
      if (match.homeTeamStats) {
        const r = match.homeTeamStats.homeRecord || match.homeTeamStats.seasonRecord;
        if (r) {
          const gp = match.homeTeamStats.seasonRecord?.gp || 1;
          match.homeSeasonRecord = { home: { ...r, winPct: Math.round((r.w/gp)*100) } };
        }
      }
      if (match.awayTeamStats) {
        const r = match.awayTeamStats.awayRecord || match.awayTeamStats.seasonRecord;
        if (r) {
          const gp = match.awayTeamStats.seasonRecord?.gp || 1;
          match.awaySeasonRecord = { away: { ...r, winPct: Math.round((r.w/gp)*100) } };
        }
      }

      // Win probability → update match probabilities
      if (summary.winProbability) {
        const { home: hp, away: ap, draw: dr } = summary.winProbability;
        match.probabilities = { ...match.probabilities, homeWin: parseFloat(hp.toFixed(1)), awayWin: parseFloat(ap.toFixed(1)), draw: parseFloat(dr.toFixed(1)), dcHome: parseFloat((hp+dr).toFixed(1)) };
        match.odds = { ...match.odds,
          homeWin: parseFloat((100/Math.max(hp,1)).toFixed(2)),
          draw:    parseFloat((100/Math.max(dr,1)).toFixed(2)),
          awayWin: parseFloat((100/Math.max(ap,1)).toFixed(2)),
          dcHome:  parseFloat((100/Math.max(hp+dr,1)).toFixed(2)),
        };
      }

      if (summary.venue)     match.venue     = summary.venue;
      if (summary.standings) match.standings = summary.standings;
      if (summary.h2h)       match.h2h       = summary.h2h;

      match.espnMatched = true;
      console.log(`    ✓ ${match.home} (${match.homeTeamStats?.last5Results?.join('')||'?'}) vs ${match.away} (${match.awayTeamStats?.last5Results?.join('')||'?'})`);
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  FOTMOB
// ─────────────────────────────────────────────────────────────
async function fetchFotMob(startDate, endDate) {
  const matches = [];
  for (let d = new Date(startDate); d <= new Date(endDate); d.setDate(d.getDate() + 1)) {
    const ds = d.toISOString().slice(0, 10).replace(/-/g, '');
    try {
      const res = await axios.get(`https://api.fotmob.com/matches?date=${ds}`, { headers: HDRS, timeout: 10000 });
      for (const lg of res.data?.leagues || []) {
        const lid = {47:'PL',42:'UCL',73:'UEL',87:'LL',54:'BL',53:'L1',55:'SA'}[lg.id];
        if (!lid) continue;
        const meta = LEAGUE_MAP[lid];
        for (const m of lg.matches || []) {
          if (m.status?.started) continue;
          const t = m.status?.utcTime ? new Date(m.status.utcTime) : null;
          matches.push({
            id: `fotmob-${m.id}`, home: m.home?.name||'Home', away: m.away?.name||'Away',
            league: meta.name, leagueId: lid, leagueFlag: meta.flag,
            date: d.toISOString().slice(0, 10),
            kickoff: t ? `${String(t.getUTCHours()).padStart(2,'0')}:${String(t.getUTCMinutes()).padStart(2,'0')}` : '15:00',
            source: 'fotmob',
          });
        }
      }
    } catch (e) { console.warn(`FotMob ${ds}: ${e.message}`); }
  }
  return matches;
}

// ─────────────────────────────────────────────────────────────
//  FOREBET
// ─────────────────────────────────────────────────────────────
async function fetchForebet(dateStr) {
  const preds = {};
  try {
    const res = await axios.get(
      `https://www.forebet.com/en/football-predictions/predictions-for-tomorrow/${dateStr}`,
      { headers: { ...HDRS, Referer: 'https://www.forebet.com/' }, timeout: 15000 }
    );
    const $ = cheerio.load(res.data);
    $('tr.forebet-prediction,.schema,.rcnt').each((_, el) => {
      try {
        const row = $(el);
        const ht = row.find('.homeTeam,.ht').text().trim();
        const at = row.find('.awayTeam,.at').text().trim();
        if (!ht || !at) return;
        const p = row.find('.foreH,.foreD,.foreA');
        const hw = safeFloat($(p[0]).text()) || 33;
        const dr = safeFloat($(p[1]).text()) || 33;
        const aw = safeFloat($(p[2]).text()) || 34;
        const o  = row.find('.od1,.od2,.od3,.o1,.x,.o2');
        const o15 = Math.min(95, hw * 0.3 + 60);
        if (!preds[`${ht}|${at}`]) {
          preds[`${ht}|${at}`] = {
            homeWinProb: hw, drawProb: dr, awayWinProb: aw,
            homeOdds:   safeFloat($(o[0]).text()) || parseFloat((100/hw).toFixed(2)),
            drawOdds:   safeFloat($(o[1]).text()) || parseFloat((100/dr).toFixed(2)),
            awayOdds:   safeFloat($(o[2]).text()) || parseFloat((100/aw).toFixed(2)),
            avgGoals:   safeFloat(row.find('.avg,.avgGoals').text()) || 2.5,
            over15Prob: parseFloat(o15.toFixed(1)), over15Odds: parseFloat((100/o15).toFixed(2)),
            dcHomeOdds: parseFloat((100/(hw+dr)).toFixed(2)),
            dcAwayOdds: parseFloat((100/(aw+dr)).toFixed(2)),
          };
        }
      } catch {}
    });
  } catch (e) { console.warn('Forebet:', e.message); }
  return preds;
}

function findForebet(home, away, preds) {
  if (preds[`${home}|${away}`]) return `${home}|${away}`;
  for (const [k] of Object.entries(preds)) {
    const [h, a] = k.split('|');
    if (teamMatch(h, home) && teamMatch(a, away)) return k;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
//  MERGE base match objects
// ─────────────────────────────────────────────────────────────
function mergeBase(matches, preds) {
  return matches.map(m => {
    const key = findForebet(m.home, m.away, preds);
    const fb  = key ? preds[key] : null;
    const hw = fb?.homeWinProb ?? 40, dr = fb?.drawProb ?? 28, aw = fb?.awayWinProb ?? 32, o15 = fb?.over15Prob ?? 72;
    return {
      ...m,
      forebetMatched: !!fb, espnMatched: false,
      homeTeamStats: null, awayTeamStats: null,
      homeSeasonRecord: null, awaySeasonRecord: null, h2h: null,
      probabilities: { homeWin: +hw.toFixed(1), draw: +dr.toFixed(1), awayWin: +aw.toFixed(1), over15: +o15.toFixed(1), over25: +Math.min(75, o15*0.7).toFixed(1), btts: +Math.min(70, o15*0.65).toFixed(1), dcHome: +(hw+dr).toFixed(1) },
      odds: { homeWin: fb?.homeOdds ?? +(100/hw).toFixed(2), draw: fb?.drawOdds ?? +(100/dr).toFixed(2), awayWin: fb?.awayOdds ?? +(100/aw).toFixed(2), dcHome: fb?.dcHomeOdds ?? +(100/(hw+dr)).toFixed(2), dcAway: fb?.dcAwayOdds ?? +(100/(aw+dr)).toFixed(2), over15: fb?.over15Odds ?? +(100/o15).toFixed(2) },
      homeAvgGoals: fb?.avgGoals ?? 1.8, awayAvgGoals: fb?.avgGoals ? fb.avgGoals * 0.8 : 1.5,
      injuries: [], dataSource: fb ? '⚡ Forebet + FotMob' : '📡 FotMob',
    };
  });
}

// ─────────────────────────────────────────────────────────────
//  RECOMMENDATIONS
// ─────────────────────────────────────────────────────────────
function buildRecs(m) {
  const p = m.probabilities || {}, o = m.odds || {};
  const hS = m.homeTeamStats, aS = m.awayTeamStats;
  const recs = [];
  const add = (type, label, prob, odds, reasons) => {
    if (!odds || !prob || prob < 55) return;
    recs.push({ type, label, confidence: Math.min(95, Math.round(prob)), odds, prob, reasons: reasons || [] });
  };
  const hR = [
    hS?.last5Results?.length ? `Last 5: ${hS.last5Results.join('')}` : null,
    hS?.avgGoalsScored != null ? `Avg ${Number(hS.avgGoalsScored).toFixed(1)} goals/game` : null,
    hS?.seasonRecord ? `Season: ${hS.seasonRecord.w}W-${hS.seasonRecord.d}D-${hS.seasonRecord.l}L` : null,
  ].filter(Boolean);
  const aR = [
    aS?.last5Results?.length ? `Last 5: ${aS.last5Results.join('')}` : null,
    aS?.avgGoalsScored != null ? `Avg ${Number(aS.avgGoalsScored).toFixed(1)} goals/game` : null,
    aS?.seasonRecord ? `Season: ${aS.seasonRecord.w}W-${aS.seasonRecord.d}D-${aS.seasonRecord.l}L` : null,
  ].filter(Boolean);
  const gR = [
    hS?.avgGoalsScored != null && aS?.avgGoalsScored != null
      ? `Combined avg ${(Number(hS.avgGoalsScored)+Number(aS.avgGoalsScored)).toFixed(1)} goals/game` : null,
    p.over15 != null ? `${p.over15}% probability of 1.5+ goals` : null,
  ].filter(Boolean);
  if (p.homeWin >= 55) add('home_win', `${m.home} Win`,     p.homeWin, o.homeWin, hR);
  if (p.awayWin >= 55) add('away_win', `${m.away} Win`,     p.awayWin, o.awayWin, aR);
  if (p.over15  >= 65) add('over15',   'Over 1.5 Goals',    p.over15,  o.over15,  gR);
  if (p.over25  >= 55) add('over25',   'Over 2.5 Goals',    p.over25,  o.over25,  gR);
  if (p.dcHome  >= 70) add('dc_home',  `${m.home} or Draw`, p.dcHome,  o.dcHome,  hR);
  return recs.sort((a, b) => b.confidence - a.confidence);
}

function buildParlays(matches) {
  const q = matches.filter(m=>m.recommendations?.length).map(m=>({match:m,rec:m.recommendations[0]})).filter(x=>x.rec.confidence>=65).sort((a,b)=>b.rec.confidence-a.rec.confidence);
  const make = (legs, type) => ({
    id:`p-${Date.now()}-${Math.random().toString(36).slice(2)}`, legCount:legs.length, type,
    riskLevel: legs.reduce((s,{rec})=>s+rec.confidence,0)/legs.length>=75?'Low':legs.reduce((s,{rec})=>s+rec.confidence,0)/legs.length>=65?'Medium':'High',
    combinedOdds:       +legs.reduce((a,{rec})=>a*(rec.odds||1),1).toFixed(2),
    impliedProbability: +(legs.reduce((a,{rec})=>a*(rec.confidence/100),1)*100).toFixed(1),
    legs: legs.map(({match:m,rec})=>({matchId:m.id,home:m.home,away:m.away,leagueFlag:m.leagueFlag,betType:rec.type,label:rec.label,confidence:rec.confidence,odds:rec.odds,date:m.date})),
  });
  const parlays=[];
  if(q.length>=2) parlays.push(make(q.slice(0,2),'double'));
  if(q.length>=3) parlays.push(make(q.slice(0,3),'treble'));
  if(q.length>=4) parlays.push(make(q.slice(0,4),'accumulator'));
  return parlays;
}

// ─────────────────────────────────────────────────────────────
//  ROUTES
// ─────────────────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ status: 'ok' }));

app.get('/api/matches', async (req, res) => {
  const { startDate, endDate, league = 'ALL' } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });
  try {
    console.log(`\n📡 ${startDate} → ${endDate} | league: ${league}`);
    const fotmob   = await fetchFotMob(startDate, endDate);
    const filtered = league === 'ALL' ? fotmob : fotmob.filter(m => m.leagueId === league);
    console.log(`FotMob: ${filtered.length} matches`);

    const allPreds = {};
    for (const date of [...new Set(filtered.map(m => m.date))]) {
      Object.assign(allPreds, await fetchForebet(date));
    }

    const merged = mergeBase(filtered, allPreds);
    await enrichWithESPN(merged);

    const espnCount = merged.filter(m => m.espnMatched).length;
    console.log(`\n✅ ESPN enriched: ${espnCount}/${merged.length}`);

    for (const m of merged) {
      m.recommendations = buildRecs(m);
      const srcs = ['📡 FotMob'];
      if (m.forebetMatched) srcs.push('⚡ Forebet');
      if (m.espnMatched)    srcs.push('📊 ESPN');
      m.dataSource = srcs.join(' + ');
    }

    res.json({
      matches: merged, parlays: buildParlays(merged),
      meta: { total: merged.length, forebetMatched: merged.filter(m=>m.forebetMatched).length, espnMatched: espnCount },
    });
  } catch (err) {
    console.error('Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Debug endpoints
app.get('/api/debug/scoreboard/:slug', async (req, res) => {
  const d = (req.query.date || new Date().toISOString().slice(0,10)).replace(/-/g,'');
  try { res.json(await getScoreboard(req.params.slug, d)); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/debug/schedule/:teamId', async (req, res) => {
  try { res.json(await getTeamSchedule(req.params.teamId)); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/debug/summary/:slug/:eventId', async (req, res) => {
  try { res.json(await getEventSummary(req.params.slug, req.params.eventId)); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.listen(PORT, () => console.log(`⚽ Parlay Analyzer → http://localhost:${PORT}`));
