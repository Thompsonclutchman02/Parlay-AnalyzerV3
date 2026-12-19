import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFavs } from '../context/FavContext';
import { IconStar } from '../components/Icons';

const whenText = iso => {
  if (!iso) return '';
  const d = new Date(iso);
  const day = d.toDateString() === new Date().toDateString() ? 'Today'
    : d.toDateString() === new Date(Date.now() + 864e5).toDateString() ? 'Tomorrow'
    : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}`;
};
const countdown = (iso, now) => {
  if (!iso) return null;
  const mins = Math.round((new Date(iso) - now) / 60000);
  if (mins < 0) return null;
  if (mins <= 5) return 'Soon';
  if (mins < 60) return `in ${mins}m`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `in ${h}h${mins % 60 && h < 3 ? ` ${mins % 60}m` : ''}`;
  const d = Math.round(h / 24);
  return `in ${d} day${d > 1 ? 's' : ''}`;
};

function Crest({ src, size = 22 }) {
  const [ok, setOk] = useState(!!src);
  if (!ok) return <span style={{ width: size, height: size, flex: 'none', borderRadius: 6, background: 'var(--bg-card-hi)' }} />;
  return <img src={src} alt="" width={size} height={size} onError={() => setOk(false)} style={{ width: size, height: size, objectFit: 'contain', flex: 'none' }} />;
}

// Status block for one game: live score, full time, or kick-off + countdown
function GameStatus({ game, now }) {
  const st = game.status?.state;
  const H = typeof game.home === 'object' ? game.home : game.homeTeam;
  const A = typeof game.away === 'object' ? game.away : game.awayTeam;
  if (st === 'in') return (
    <div style={{ textAlign: 'right' }}>
      <div className="num" style={{ fontSize: 17, fontWeight: 600 }}>{H?.score ?? 0}–{A?.score ?? 0}</div>
      <div style={{ fontSize: 12, color: 'var(--live)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end' }}>
        <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--live)', animation: 'pulse 1.4s infinite' }} />{game.status.detail || 'Live'}
      </div>
    </div>
  );
  if (st === 'post') return (
    <div style={{ textAlign: 'right' }}>
      <div className="num" style={{ fontSize: 17, fontWeight: 600 }}>{H?.score ?? '–'}–{A?.score ?? '–'}</div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{/postpone|cancel/i.test(game.status?.name || '') ? 'Postponed' : 'Full time'}</div>
    </div>
  );
  const cd = countdown(game.date, now);
  return (
    <div style={{ textAlign: 'right' }}>
      <div className="num" style={{ fontSize: 13, fontWeight: 600 }}>{whenText(game.date)}</div>
      {cd && <div style={{ fontSize: 12, color: cd === 'Soon' ? 'var(--accent)' : 'var(--muted)', marginTop: 2 }}>{cd}</div>}
    </div>
  );
}

export default function FavouritesPage() {
  const { teams, matches, toggleTeam, toggleMatch, isMatch } = useFavs();
  const [events, setEvents] = useState({});       // matchId → live status
  const [schedules, setSchedules] = useState({}); // teamId → { upcoming, last } | 'error'
  const [now, setNow] = useState(() => new Date());
  const matchIds = Object.keys(matches).sort().join(',');
  const teamIds = Object.keys(teams).sort().join(',');

  // Starred matches: refresh status every minute
  useEffect(() => {
    if (!matchIds) return;
    let stop = false;
    const load = () => fetch(`/api/events?ids=${matchIds}`).then(r => r.json()).then(d => {
      if (!stop) setEvents(Object.fromEntries((d.events || []).filter(e => e.found).map(e => [e.id, e])));
    }).catch(() => {});
    load();
    const id = setInterval(() => { load(); setNow(new Date()); }, 60_000);
    return () => { stop = true; clearInterval(id); };
  }, [matchIds]);

  // Followed teams: their next games
  useEffect(() => {
    if (!teamIds) return;
    Object.values(teams).forEach(t => {
      fetch(`/api/team-next?teamId=${t.id}&league=${t.leagueId || ''}`).then(r => (r.ok ? r.json() : Promise.reject()))
        .then(d => setSchedules(s => ({ ...s, [t.id]: d })), () => setSchedules(s => ({ ...s, [t.id]: 'error' })));
    });
  }, [teamIds]); // eslint-disable-line

  const starred = Object.values(matches).map(m => {
    const e = events[m.id];
    return e ? { ...m, ...e, home: e.home?.name || m.home, away: e.away?.name || m.away, homeTeam: e.home, awayTeam: e.away, kickoffISO: e.date || m.kickoffISO }
             : { ...m, date: m.kickoffISO, status: { state: 'pre' } };
  }).sort((a, b) => {
    const rank = g => (g.status?.state === 'in' ? 0 : g.status?.state === 'pre' ? 1 : 2);
    return rank(a) - rank(b) || new Date(a.kickoffISO) - new Date(b.kickoffISO);
  });
  const teamList = Object.values(teams).sort((a, b) => a.name.localeCompare(b.name));
  const empty = !starred.length && !teamList.length;

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>Favourites</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>Matches you starred and the teams you follow, with live scores and their next games.</p>

      {empty && (
        <div className="log-empty">
          <div style={{ width: 52, height: 52, borderRadius: 14, background: 'var(--bg-card-hi)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}><IconStar size={24} /></div>
          <h2 style={{ margin: '14px 0 0', fontSize: 18, fontWeight: 600 }}>Nothing starred yet</h2>
          <p style={{ margin: '6px auto 0', maxWidth: 340, fontSize: 14, lineHeight: '20px', color: 'var(--muted)' }}>
            On Matches, tap the <strong style={{ color: 'var(--white)' }}>star</strong> under a kick-off time to keep that match here. To follow a team, open a match's stats and tap <strong style={{ color: 'var(--white)' }}>Follow</strong> next to the team.
          </p>
          <Link to="/analyzer" className="btn-accent" style={{ marginTop: 18, textDecoration: 'none' }}>Go to Matches</Link>
        </div>
      )}

      {starred.length > 0 && (
        <section style={{ marginTop: 22 }}>
          <h2 className="group-h" style={{ padding: '0 4px 8px' }}><span>Starred matches</span><span className="num">{starred.length}</span></h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {starred.map(g => (
              <li key={g.id} className="fav-card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {[[g.home, g.homeTeam?.logo || g.homeLogo], [g.away, g.awayTeam?.logo || g.awayLogo]].map(([name, logo], i) => (
                    <div key={i} className="team-name" style={{ fontSize: 15, fontWeight: 600, lineHeight: '24px' }}><Crest src={logo} size={18} /><span>{name}</span></div>
                  ))}
                  {g.league && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{g.league}</div>}
                </div>
                <GameStatus game={g} now={now} />
                <button className="star-btn on" style={{ marginTop: 0 }} aria-label={`Unstar ${g.home} v ${g.away}`} onClick={() => toggleMatch(g)}><IconStar size={18} filled /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {teamList.length > 0 && (
        <section style={{ marginTop: 26 }}>
          <h2 className="group-h" style={{ padding: '0 4px 8px' }}><span>Teams you follow</span><span className="num">{teamList.length}</span></h2>
          <div className="fav-teams">
            {teamList.map(t => {
              const sch = schedules[t.id];
              const next = sch && sch !== 'error' ? sch.upcoming?.[0] : null;
              const later = sch && sch !== 'error' ? (sch.upcoming || []).slice(1) : [];
              const last = sch && sch !== 'error' ? sch.last : null;
              const lastLine = last && (() => {
                const home = String(last.home?.id) === String(t.id);
                const my = home ? last.home?.score : last.away?.score, op = home ? last.away?.score : last.home?.score;
                if (my == null || op == null) return null;
                const res = my > op ? 'Won' : my < op ? 'Lost' : 'Drew';
                return `Last: ${res} ${my}–${op} v ${home ? last.away?.name : last.home?.name}`;
              })();
              return (
                <article key={t.id} className="fav-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Crest src={t.logo} size={30} />
                    <h3 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 17, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</h3>
                    <button className="follow-btn on" aria-pressed="true" onClick={() => toggleTeam(t)}><IconStar size={14} filled />Following</button>
                  </div>

                  {!sch && <div className="skeleton" style={{ height: 64, marginTop: 12, borderRadius: 12 }} />}
                  {sch === 'error' && <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--muted)' }}>Couldn't load fixtures right now.</p>}
                  {sch && sch !== 'error' && !next && <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--muted)' }}>No upcoming game listed by ESPN yet.</p>}

                  {next && (
                    <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: '#1B2024' }}>
                      <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span>{next.status?.state === 'in' ? 'Playing now' : 'Next game'}</span>{next.league && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{next.league}</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          {[next.home, next.away].map((s, i) => (
                            <div key={i} className="team-name" style={{ fontSize: 14, lineHeight: '22px', fontWeight: String(s?.id) === String(t.id) ? 700 : 500, color: String(s?.id) === String(t.id) ? 'var(--white)' : 'var(--soft-dim)' }}>
                              <Crest src={s?.logo} size={16} /><span>{s?.name}</span>
                            </div>
                          ))}
                        </div>
                        <GameStatus game={next} now={now} />
                      </div>
                      <button className={`follow-btn${isMatch(next.id) ? ' on' : ''}`} style={{ marginTop: 10 }} aria-pressed={isMatch(next.id)}
                        onClick={() => toggleMatch({ id: next.id, home: next.home?.name, away: next.away?.name, homeLogo: next.home?.logo, awayLogo: next.away?.logo, kickoffISO: next.date, league: next.league })}>
                        <IconStar size={13} filled={isMatch(next.id)} />{isMatch(next.id) ? 'Starred' : 'Star this match'}
                      </button>
                    </div>
                  )}
                  {later.length > 0 && (
                    <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
                      {later.map(g => {
                        const home = String(g.home?.id) === String(t.id);
                        return (
                          <li key={g.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '7px 2px', borderTop: '1px solid var(--border)', color: 'var(--soft-dim)' }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{home ? 'v' : 'at'} {home ? g.away?.name : g.home?.name}</span>
                            <span className="num" style={{ flex: 'none', color: 'var(--muted)' }}>{whenText(g.date)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {lastLine && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{lastLine}</div>}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
