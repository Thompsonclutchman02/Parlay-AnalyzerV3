import { useEffect, useMemo, useRef, useState } from 'react';
import { useFavs } from '../context/FavContext';
import { IconSearch, IconX, IconStar } from './Icons';

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
let teamsPromise = null;   // load the team list once per visit
const loadTeams = () => (teamsPromise ||= fetch('/api/teams').then(r => (r.ok ? r.json() : { teams: [] })).then(d => d.teams || [], () => { teamsPromise = null; return []; }));

const kick = m => (m.isLive ? (m.statusText || 'Live') : m.isCompleted ? 'FT'
  : m.kickoffISO ? new Date(m.kickoffISO).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : m.kickoff);

function Crest({ src }) {
  const [ok, setOk] = useState(!!src);
  return ok ? <img src={src} alt="" width="22" height="22" onError={() => setOk(false)} style={{ width: 22, height: 22, objectFit: 'contain', flex: 'none' }} />
            : <span style={{ width: 22, height: 22, borderRadius: 6, background: 'var(--bg-card-hi)', flex: 'none' }} />;
}

// Search bar: matches on the loaded day(s) and every team in the covered leagues
export default function TeamSearch({ matches, dayLabel, onPickMatch }) {
  const { isTeam, toggleTeam } = useFavs();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [teams, setTeams] = useState(null);
  const input = useRef(null);
  const nq = norm(q);

  useEffect(() => { if (open && !teams) loadTeams().then(setTeams); }, [open, teams]);
  useEffect(() => {
    if (!open) return;
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); input.current?.blur(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const hitMatches = useMemo(() => (nq.length < 2 ? [] :
    matches.filter(m => norm(m.home).includes(nq) || norm(m.away).includes(nq)).slice(0, 6)), [matches, nq]);
  const hitTeams = useMemo(() => {
    if (nq.length < 2 || !teams) return [];
    const score = t => { const n = norm(t.name), s = norm(t.short), a = norm(t.abbr);
      return n.startsWith(nq) || s.startsWith(nq) || a === nq ? 0 : n.includes(` ${nq}`) ? 1 : n.includes(nq) || s.includes(nq) ? 2 : 9; };
    return teams.map(t => [score(t), t]).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, 8).map(([, t]) => t);
  }, [teams, nq]);
  const matchFor = id => matches.find(m => String(m.homeId) === String(id) || String(m.awayId) === String(id));
  const pick = m => { setOpen(false); setQ(''); input.current?.blur(); onPickMatch(m); };
  const showPanel = open && nq.length >= 2;

  return (
    <div style={{ position: 'relative' }}>
      <label className="search-field">
        <span aria-hidden="true" style={{ display: 'flex', color: 'var(--muted)' }}><IconSearch /></span>
        <input ref={input} type="search" value={q} placeholder="Search teams" aria-label="Search teams" autoComplete="off" enterKeyHint="search"
          onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} />
        {q && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus(); }}><IconX size={14} /></button>}
      </label>

      {showPanel && (
        <>
          <div className="search-backdrop" onClick={() => setOpen(false)} />
          <div className="search-panel" role="region" aria-label="Search results">
            {hitMatches.length > 0 && (
              <section>
                <h3 className="search-h">Playing {dayLabel.toLowerCase() === 'today' ? 'today' : `· ${dayLabel}`}</h3>
                {hitMatches.map(m => (
                  <button key={m.id} className="search-row" onClick={() => pick(m)}>
                    <span className="num" style={{ width: 44, flex: 'none', fontSize: 12, fontWeight: 600, color: m.isLive ? 'var(--live)' : 'var(--soft-dim)' }}>{kick(m)}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="search-name">{m.home} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>v</span> {m.away}</span>
                      <span className="search-sub">{m.league}</span>
                    </span>
                    {(m.isLive || m.isCompleted) && m.homeScore != null && <span className="num" style={{ fontWeight: 600 }}>{m.homeScore}–{m.awayScore}</span>}
                  </button>
                ))}
              </section>
            )}
            <section>
              <h3 className="search-h">Teams</h3>
              {!teams && <div style={{ padding: '6px 12px 12px' }}><div className="skeleton" style={{ height: 44, borderRadius: 10 }} /></div>}
              {teams && hitTeams.length === 0 && (
                <p style={{ margin: 0, padding: '4px 14px 14px', fontSize: 13, color: 'var(--muted)', lineHeight: '19px' }}>
                  {teams.length ? `No team matching "${q}" in the leagues we cover.` : "Couldn't load the team list. Try again in a moment."}
                </p>
              )}
              {hitTeams.map(t => {
                const m = matchFor(t.id); const on = isTeam(t.id);
                return (
                  <div key={t.id} className="search-row" style={{ cursor: 'default' }}>
                    <Crest src={t.logo} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="search-name">{t.name}</span>
                      <span className="search-sub">{t.league}{m && <> · <button className="search-link" onClick={() => pick(m)}>plays {kick(m)}{m.isLive ? '' : ' ' + (dayLabel.toLowerCase() === 'today' ? 'today' : '')}</button></>}</span>
                    </span>
                    <button className={`follow-btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleTeam({ id: t.id, name: t.name, logo: t.logo, leagueId: t.leagueId })}>
                      <IconStar size={13} filled={on} />{on ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
