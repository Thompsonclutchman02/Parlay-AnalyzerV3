import { createContext, useContext, useEffect, useState } from 'react';

// Starred matches and followed teams, kept on this device.
const KEY = 'parlay-analyzer-favs';
const FavContext = createContext(null);

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY)) || {};
    const cutoff = Date.now() - 3 * 24 * 3600_000;   // drop starred matches 3 days after kick-off
    const matches = Object.fromEntries(Object.entries(v.matches || {}).filter(([, m]) => !m.kickoffISO || new Date(m.kickoffISO).getTime() > cutoff));
    return { teams: v.teams || {}, matches };
  } catch { return { teams: {}, matches: {} }; }
}

export function FavProvider({ children }) {
  const [fav, setFav] = useState(load);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(fav)); } catch { /* private mode */ } }, [fav]);

  const toggleTeam = team => setFav(f => {
    const teams = { ...f.teams };
    if (teams[team.id]) delete teams[team.id]; else teams[team.id] = { ...team, since: Date.now() };
    return { ...f, teams };
  });
  const toggleMatch = m => setFav(f => {
    const matches = { ...f.matches };
    if (matches[m.id]) delete matches[m.id];
    else matches[m.id] = { id: String(m.id), home: m.home, away: m.away, homeLogo: m.homeLogo || null, awayLogo: m.awayLogo || null,
                           kickoffISO: m.kickoffISO || null, league: m.league || '', leagueId: m.leagueId || null };
    return { ...f, matches };
  });

  const value = {
    teams: fav.teams, matches: fav.matches, toggleTeam, toggleMatch,
    isTeam: id => !!fav.teams[String(id)], isMatch: id => !!fav.matches[String(id)],
    count: Object.keys(fav.teams).length + Object.keys(fav.matches).length,
  };
  return <FavContext.Provider value={value}>{children}</FavContext.Provider>;
}

export const useFavs = () => useContext(FavContext);
