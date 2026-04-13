// ──────────────────────────────────────────────────────────
//  PARLAY ANALYZER – Mock Data Layer
//  Mirrors real API structure: swap fetchMatches() for a
//  real API call and nothing else changes.
// ──────────────────────────────────────────────────────────

export const LEAGUES = [
  { id: 'PL',   name: 'Premier League',          country: 'England',       flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 'UCL',  name: 'UEFA Champions League',   country: 'Europe',        flag: '🇪🇺' },
  { id: 'UEL',  name: 'Europa League',           country: 'Europe',        flag: '🇪🇺' },
  { id: 'LL',   name: 'La Liga',                 country: 'Spain',         flag: '🇪🇸' },
  { id: 'BL',   name: 'Bundesliga',              country: 'Germany',       flag: '🇩🇪' },
  { id: 'L1',   name: 'Ligue 1',                 country: 'France',        flag: '🇫🇷' },
  { id: 'SA',   name: 'Serie A',                 country: 'Italy',         flag: '🇮🇹' },
  { id: 'INT',  name: 'International',           country: 'Various',       flag: '🌍' },
];

// Team stat profiles – used to generate realistic match data
const TEAMS = {
  // Premier League
  'Man City':       { league:'PL', attack:9.1, defense:8.2, form:[1,1,1,0,1], homeAdv:1.15, avgGoals:2.4 },
  'Arsenal':        { league:'PL', attack:8.4, defense:8.0, form:[1,1,0,1,1], homeAdv:1.12, avgGoals:2.1 },
  'Liverpool':      { league:'PL', attack:8.7, defense:7.9, form:[1,0,1,1,1], homeAdv:1.14, avgGoals:2.3 },
  'Chelsea':        { league:'PL', attack:7.5, defense:7.2, form:[0,1,0,1,1], homeAdv:1.10, avgGoals:1.9 },
  'Man Utd':        { league:'PL', attack:6.8, defense:6.5, form:[0,1,0,0,1], homeAdv:1.08, avgGoals:1.6 },
  'Tottenham':      { league:'PL', attack:7.2, defense:6.8, form:[1,0,1,0,1], homeAdv:1.09, avgGoals:1.8 },
  'Newcastle':      { league:'PL', attack:7.0, defense:7.5, form:[1,1,0,1,0], homeAdv:1.11, avgGoals:1.7 },
  'Aston Villa':    { league:'PL', attack:7.3, defense:6.9, form:[1,0,1,1,0], homeAdv:1.08, avgGoals:1.8 },
  // La Liga
  'Real Madrid':    { league:'LL', attack:9.0, defense:8.5, form:[1,1,1,1,0], homeAdv:1.16, avgGoals:2.5 },
  'Barcelona':      { league:'LL', attack:8.8, defense:7.8, form:[1,1,0,1,1], homeAdv:1.14, avgGoals:2.3 },
  'Atletico':       { league:'LL', attack:7.6, defense:8.8, form:[1,1,0,1,1], homeAdv:1.13, avgGoals:1.6 },
  'Sevilla':        { league:'LL', attack:7.0, defense:7.2, form:[0,1,1,0,1], homeAdv:1.07, avgGoals:1.7 },
  'Villarreal':     { league:'LL', attack:6.9, defense:7.0, form:[1,0,0,1,1], homeAdv:1.06, avgGoals:1.6 },
  // Bundesliga
  'Bayern Munich':  { league:'BL', attack:9.3, defense:8.0, form:[1,1,1,1,1], homeAdv:1.18, avgGoals:2.8 },
  'Dortmund':       { league:'BL', attack:8.2, defense:7.0, form:[1,1,0,1,0], homeAdv:1.12, avgGoals:2.2 },
  'Leverkusen':     { league:'BL', attack:8.0, defense:7.8, form:[1,1,1,0,1], homeAdv:1.11, avgGoals:2.0 },
  'RB Leipzig':     { league:'BL', attack:7.8, defense:7.5, form:[0,1,1,1,0], homeAdv:1.09, avgGoals:2.0 },
  // Ligue 1
  'PSG':            { league:'L1', attack:9.2, defense:7.5, form:[1,1,1,0,1], homeAdv:1.17, avgGoals:2.7 },
  'Monaco':         { league:'L1', attack:7.4, defense:7.0, form:[1,0,1,1,0], homeAdv:1.08, avgGoals:1.9 },
  'Lyon':           { league:'L1', attack:7.0, defense:6.8, form:[0,1,0,1,1], homeAdv:1.07, avgGoals:1.8 },
  'Marseille':      { league:'L1', attack:7.2, defense:6.9, form:[1,1,0,0,1], homeAdv:1.09, avgGoals:1.7 },
  // Serie A
  'Inter Milan':    { league:'SA', attack:8.3, defense:8.1, form:[1,1,1,0,1], homeAdv:1.13, avgGoals:2.1 },
  'AC Milan':       { league:'SA', attack:7.8, defense:7.6, form:[0,1,1,1,0], homeAdv:1.10, avgGoals:1.9 },
  'Juventus':       { league:'SA', attack:7.5, defense:7.9, form:[1,0,1,0,1], homeAdv:1.09, avgGoals:1.7 },
  'Napoli':         { league:'SA', attack:8.0, defense:7.4, form:[1,1,0,1,1], homeAdv:1.11, avgGoals:2.0 },
  // UCL / UEL
  'Porto':          { league:'UCL', attack:7.5, defense:7.3, form:[1,1,0,1,0], homeAdv:1.10, avgGoals:1.9 },
  'Ajax':           { league:'UCL', attack:7.8, defense:6.8, form:[0,1,1,1,0], homeAdv:1.08, avgGoals:2.2 },
  'Benfica':        { league:'UCL', attack:7.6, defense:7.1, form:[1,0,1,1,1], homeAdv:1.09, avgGoals:2.0 },
  'Celtic':         { league:'UEL', attack:7.0, defense:6.5, form:[1,1,1,0,0], homeAdv:1.12, avgGoals:2.0 },
  'Rangers':        { league:'UEL', attack:6.8, defense:6.6, form:[1,0,1,0,1], homeAdv:1.10, avgGoals:1.7 },
  // International
  'France':         { league:'INT', attack:8.5, defense:8.0, form:[1,1,0,1,1], homeAdv:1.10, avgGoals:2.2 },
  'Spain':          { league:'INT', attack:8.3, defense:8.2, form:[1,1,1,0,1], homeAdv:1.09, avgGoals:2.0 },
  'Germany':        { league:'INT', attack:7.9, defense:7.8, form:[0,1,1,1,0], homeAdv:1.08, avgGoals:2.0 },
  'England':        { league:'INT', attack:8.0, defense:7.9, form:[1,0,1,1,1], homeAdv:1.09, avgGoals:1.9 },
  'Brazil':         { league:'INT', attack:8.4, defense:7.5, form:[1,1,0,1,1], homeAdv:1.07, avgGoals:2.1 },
  'Portugal':       { league:'INT', attack:8.2, defense:7.7, form:[1,1,1,0,1], homeAdv:1.08, avgGoals:2.1 },
};

// Matchup templates – (home, away, league, dateOffset)
const FIXTURE_TEMPLATES = [
  // Premier League
  ['Arsenal', 'Man City', 'PL', 0],
  ['Liverpool', 'Chelsea', 'PL', 0],
  ['Tottenham', 'Man Utd', 'PL', 0],
  ['Newcastle', 'Aston Villa', 'PL', 1],
  ['Man City', 'Liverpool', 'PL', 1],
  ['Chelsea', 'Arsenal', 'PL', 2],
  ['Man Utd', 'Tottenham', 'PL', 3],
  ['Aston Villa', 'Newcastle', 'PL', 4],
  // La Liga
  ['Real Madrid', 'Barcelona', 'LL', 0],
  ['Atletico', 'Sevilla', 'LL', 1],
  ['Barcelona', 'Villarreal', 'LL', 2],
  ['Real Madrid', 'Atletico', 'LL', 3],
  // Bundesliga
  ['Bayern Munich', 'Dortmund', 'BL', 0],
  ['Leverkusen', 'RB Leipzig', 'BL', 1],
  ['Dortmund', 'Leverkusen', 'BL', 2],
  ['RB Leipzig', 'Bayern Munich', 'BL', 3],
  // Ligue 1
  ['PSG', 'Monaco', 'L1', 0],
  ['Lyon', 'Marseille', 'L1', 1],
  ['Marseille', 'PSG', 'L1', 2],
  ['Monaco', 'Lyon', 'L1', 3],
  // Serie A
  ['Inter Milan', 'AC Milan', 'SA', 0],
  ['Juventus', 'Napoli', 'SA', 1],
  ['Napoli', 'Inter Milan', 'SA', 2],
  ['AC Milan', 'Juventus', 'SA', 3],
  // UCL
  ['Real Madrid', 'Bayern Munich', 'UCL', 0],
  ['Arsenal', 'Inter Milan', 'UCL', 1],
  ['Porto', 'Ajax', 'UCL', 2],
  ['Barcelona', 'Benfica', 'UCL', 3],
  // UEL
  ['Man Utd', 'Lyon', 'UEL', 1],
  ['Celtic', 'Rangers', 'UEL', 2],
  // International
  ['France', 'Spain', 'INT', 0],
  ['Germany', 'England', 'INT', 1],
  ['Brazil', 'Portugal', 'INT', 2],
];

function seededRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return Math.abs(s) / 0xffffffff;
  };
}

function generateMatch(home, away, leagueId, date, id) {
  const ht = TEAMS[home];
  const at = TEAMS[away];
  const seed = id * 31 + date.getDate() * 7;
  const rng = seededRandom(seed);

  const homeStrength = ((ht.attack + ht.defense) / 2) * ht.homeAdv;
  const awayStrength = (at.attack + at.defense) / 2;

  const formHome = ht.form.reduce((a, b) => a + b, 0) / ht.form.length;
  const formAway = at.form.reduce((a, b) => a + b, 0) / at.form.length;

  const homeScore = homeStrength * (0.85 + rng() * 0.3) * (0.7 + formHome * 0.3);
  const awayScore = awayStrength * (0.85 + rng() * 0.3) * (0.7 + formAway * 0.3);
  const total = homeScore + awayScore;

  const homeWinProb = Math.min(0.88, Math.max(0.12, homeScore / total));
  const awayWinProb = Math.min(0.88, Math.max(0.12, awayScore / total));
  const drawProb = Math.max(0.08, 1 - homeWinProb - awayWinProb);

  // Normalize
  const sum = homeWinProb + drawProb + awayWinProb;
  const hw = homeWinProb / sum;
  const dp = drawProb / sum;
  const aw = awayWinProb / sum;

  const avgGoals = (ht.avgGoals + at.avgGoals) / 2;
  const over15Prob = Math.min(0.95, avgGoals * 0.35 + 0.25 + rng() * 0.1);
  const over25Prob = Math.min(0.85, avgGoals * 0.22 + rng() * 0.1);
  const bttsProb   = Math.min(0.85, avgGoals * 0.18 + 0.28 + rng() * 0.1);

  const homeOdds  = parseFloat((1 / hw).toFixed(2));
  const drawOdds  = parseFloat((1 / dp).toFixed(2));
  const awayOdds  = parseFloat((1 / aw).toFixed(2));
  const dcHomeOdds= parseFloat((1 / (hw + dp)).toFixed(2));
  const dcAwayOdds= parseFloat((1 / (aw + dp)).toFixed(2));
  const over15Odds= parseFloat((1 / over15Prob).toFixed(2));

  const kickoffHour = 12 + Math.floor(rng() * 6);
  const kickoffMin  = [0, 30, 45][Math.floor(rng() * 3)];
  const timeStr = `${String(kickoffHour).padStart(2,'0')}:${String(kickoffMin).padStart(2,'0')}`;

  const league = LEAGUES.find(l => l.id === leagueId);

  return {
    id: `match-${id}-${date.toISOString().slice(0,10)}`,
    home,
    away,
    league: league?.name || leagueId,
    leagueId,
    leagueFlag: league?.flag || '⚽',
    date: date.toISOString().slice(0,10),
    kickoff: timeStr,
    homeForm: ht.form,
    awayForm: at.form,
    homeAvgGoals: ht.avgGoals,
    awayAvgGoals: at.avgGoals,
    probabilities: {
      homeWin: parseFloat((hw * 100).toFixed(1)),
      draw:    parseFloat((dp * 100).toFixed(1)),
      awayWin: parseFloat((aw * 100).toFixed(1)),
      over15:  parseFloat((over15Prob * 100).toFixed(1)),
      over25:  parseFloat((over25Prob * 100).toFixed(1)),
      btts:    parseFloat((bttsProb * 100).toFixed(1)),
    },
    odds: {
      homeWin: homeOdds,
      draw:    drawOdds,
      awayWin: awayOdds,
      dcHome:  dcHomeOdds,
      dcAway:  dcAwayOdds,
      over15:  over15Odds,
    },
    keyStats: {
      h2hHomeWins: Math.floor(rng() * 6) + 1,
      h2hDraws:    Math.floor(rng() * 4),
      h2hAwayWins: Math.floor(rng() * 4),
      homeGoalsFor:  parseFloat((ht.avgGoals * (0.9 + rng() * 0.2)).toFixed(1)),
      awayGoalsFor:  parseFloat((at.avgGoals * (0.9 + rng() * 0.2)).toFixed(1)),
      homeGoalsAgainst: parseFloat((1.5 * (1.1 - ht.defense / 10) * (0.9 + rng() * 0.2)).toFixed(1)),
      awayGoalsAgainst: parseFloat((1.5 * (1.1 - at.defense / 10) * (0.9 + rng() * 0.2)).toFixed(1)),
    },
    injuries: generateInjuries(home, away, rng),
  };
}

function generateInjuries(home, away, rng) {
  const pool = {
    'Man City':    ['K. De Bruyne', 'J. Doku'],
    'Arsenal':     ['B. Saka', 'M. Ødegaard'],
    'Liverpool':   ['D. Núñez', 'A. Mac Allister'],
    'Chelsea':     ['M. Mudryk', 'R. James'],
    'Man Utd':     ['M. Rashford', 'B. Fernandes'],
    'Real Madrid': ['V. Bellingham', 'K. Mbappé'],
    'Barcelona':   ['R. Lewandowski', 'G. Pedri'],
    'Bayern Munich':['H. Kane', 'L. Goretzka'],
    'PSG':         ['O. Dembélé', 'M. Ruiz'],
    'Inter Milan': ['L. Martínez', 'M. Barella'],
  };
  const injuries = [];
  const homePlayers = pool[home] || [];
  const awayPlayers = pool[away] || [];
  if (homePlayers.length && rng() < 0.35) injuries.push({ team: home, player: homePlayers[0], status: 'Doubtful' });
  if (homePlayers.length > 1 && rng() < 0.2) injuries.push({ team: home, player: homePlayers[1], status: 'Out' });
  if (awayPlayers.length && rng() < 0.3) injuries.push({ team: away, player: awayPlayers[0], status: 'Doubtful' });
  return injuries;
}

// Public API
export function fetchMatches(startDate, endDate, leagueFilter = 'ALL') {
  const matches = [];
  const start = new Date(startDate);
  const end   = new Date(endDate);

  FIXTURE_TEMPLATES.forEach((tmpl, idx) => {
    const [home, away, leagueId, offset] = tmpl;
    const matchDate = new Date(start);
    matchDate.setDate(matchDate.getDate() + (offset % Math.max(1, Math.ceil((end - start) / 86400000 + 1))));
    if (matchDate >= start && matchDate <= end) {
      if (leagueFilter === 'ALL' || leagueFilter === leagueId) {
        matches.push(generateMatch(home, away, leagueId, matchDate, idx));
      }
    }
  });

  return matches.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}
