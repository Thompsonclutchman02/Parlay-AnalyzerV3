// Download finished results from ESPN into model/data/results.json.
//
//   node model/fetch.mjs            → every year from FIRST_YEAR to now
//   node model/fetch.mjs --recent   → only this year and last year, merged
//                                     into the existing file (weekly refresh)
//
// ESPN returns a whole calendar year of one competition in a single call
// (scoreboard?dates=YYYY), so a full rebuild is ~14 leagues × 6 years.
import { readFile, writeFile } from 'node:fs/promises';
import { SLUGS } from './leagues.mjs';

const FIRST_YEAR = 2021;
const OUT = new URL('./data/results.json', import.meta.url);
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const recent = process.argv.includes('--recent');

async function getJson(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(res => setTimeout(res, 1500 * i));
    }
  }
}

// Row: [eventId, kickoff ISO, slug, homeId, awayId, homeGoals, awayGoals]
// Only matches that finished in normal time: extra time and penalties
// change the score bookmakers settle on, and postponed games have none.
function rowsFrom(events, slug, teams) {
  const rows = [];
  for (const ev of events || []) {
    const c = ev.competitions?.[0];
    if (c?.status?.type?.name !== 'STATUS_FULL_TIME') continue;
    const h = c.competitors?.find(x => x.homeAway === 'home');
    const a = c.competitors?.find(x => x.homeAway === 'away');
    const hs = parseInt(h?.score, 10), as = parseInt(a?.score, 10);
    if (!h?.team?.id || !a?.team?.id || isNaN(hs) || isNaN(as)) continue;
    teams[h.team.id] = h.team.displayName;
    teams[a.team.id] = a.team.displayName;
    rows.push([ev.id, c.date || ev.date, slug, h.team.id, a.team.id, hs, as]);
  }
  return rows;
}

const now = new Date().getUTCFullYear();
const years = [];
for (let y = recent ? now - 1 : FIRST_YEAR; y <= now; y++) years.push(y);

let store = { teams: {}, rows: [] };
if (recent) {
  try { store = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* first run */ }
}
const byId = new Map(store.rows.map(r => [r[0], r]));
const teams = store.teams;

for (const slug of SLUGS) {
  for (const y of years) {
    const data = await getJson(`${BASE}/${slug}/scoreboard?dates=${y}&limit=1000`);
    const rows = rowsFrom(data.events, slug, teams);
    for (const r of rows) byId.set(r[0], r);
    console.log(`${slug} ${y}: ${data.events?.length ?? 0} events, ${rows.length} finished`);
    if ((data.events?.length ?? 0) >= 1000) console.warn(`  ⚠ ${slug} ${y} hit the 1000 limit`);
  }
}

const rows = [...byId.values()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), teams, rows }));
console.log(`\n${rows.length} results, ${Object.keys(teams).length} teams → model/data/results.json`);
