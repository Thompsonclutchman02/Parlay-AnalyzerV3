// Favourites API: live status for starred matches and upcoming games for
// followed teams. Self-contained: it does not touch the scoreboard/summary
// pipeline in app.cjs, it only reuses its headers and league list.
const axios = require('axios');

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const cache = new Map();
const cached = async (key, ttl, fn) => {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.v;
  const v = await fn();
  cache.set(key, { v, exp: Date.now() + ttl });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return v;
};

const side = (comp, ha) => {
  const c = comp?.competitors?.find(x => x.homeAway === ha) || {};
  const t = c.team || {};
  const score = c.score?.displayValue ?? c.score;
  return { id: t.id ? String(t.id) : null, name: t.displayName || t.name || '', logo: t.logos?.[0]?.href || t.logo || null,
           score: score === undefined || score === null || score === '' ? null : parseInt(score, 10) };
};
const statusOf = comp => {
  const t = comp?.status?.type || {};
  return { state: t.state || 'pre', completed: !!t.completed, detail: t.shortDetail || t.detail || '', name: t.name || '' };
};

module.exports = function registerFavourites(app, { LEAGUES, HDRS }) {
  // GET /api/events?ids=1,2,3 → current status and score of each match (60 s cache)
  app.get('/api/events', async (req, res) => {
    const ids = String(req.query.ids || '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s)).slice(0, 30);
    if (!ids.length) return res.json({ events: [] });
    const events = await Promise.all(ids.map(id => cached(`ev:${id}`, 60_000, async () => {
      try {
        const r = await axios.get(`${ESPN}/all/summary?event=${id}`, { headers: HDRS, timeout: 12000 });
        const comp = r.data?.header?.competitions?.[0];
        if (!comp) return { id, found: false };
        return { id, found: true, date: comp.date, status: statusOf(comp), home: side(comp, 'home'), away: side(comp, 'away'),
                 league: r.data?.header?.league?.name || null };
      } catch { return { id, found: false }; }
    })));
    res.json({ events });
  });

  // GET /api/team-next?teamId=359&league=PL → the team's next games (30 min cache)
  app.get('/api/team-next', async (req, res) => {
    const teamId = String(req.query.teamId || '');
    if (!/^\d+$/.test(teamId)) return res.status(400).json({ error: 'teamId required' });
    const slug = LEAGUES[req.query.league]?.slug || 'all';
    const games = await cached(`team:${slug}:${teamId}`, 30 * 60_000, async () => {
      const out = new Map();
      // ESPN lists fixtures (upcoming) separately from results
      for (const q of ['?fixture=true', '']) {
        try {
          const r = await axios.get(`${ESPN}/${slug}/teams/${teamId}/schedule${q}`, { headers: HDRS, timeout: 12000 });
          for (const ev of r.data?.events || []) {
            const comp = ev.competitions?.[0];
            if (!comp || !ev.id) continue;
            out.set(String(ev.id), { id: String(ev.id), date: comp.date || ev.date, status: statusOf(comp),
              home: side(comp, 'home'), away: side(comp, 'away'),
              league: ev.league?.name || ev.season?.displayName || comp.type?.text || null });
          }
        } catch { /* try the next form */ }
        if ([...out.values()].some(g => g.status.state !== 'post')) break;
      }
      return [...out.values()];
    });
    const now = Date.now();
    const upcoming = games.filter(g => g.status.state !== 'post' && new Date(g.date).getTime() > now - 3 * 3600_000)
      .sort((a, b) => new Date(a.date) - new Date(b.date)).slice(0, 3);
    const last = games.filter(g => g.status.state === 'post').sort((a, b) => new Date(b.date) - new Date(a.date))[0] || null;
    res.json({ teamId, upcoming, last });
  });
};
