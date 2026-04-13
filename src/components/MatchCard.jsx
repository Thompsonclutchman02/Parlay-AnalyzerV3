import { useState } from 'react';

const FORM_DOT = { 1: { color: 'var(--win)', label: 'W' }, 0: { color: 'var(--loss)', label: 'L' } };

export default function MatchCard({ match }) {
  const [open, setOpen] = useState(false);
  const { home, away, probabilities: p, odds: o, league, leagueFlag, kickoff, homeForm, awayForm } = match;

  const dominant = p.homeWin > p.awayWin ? 'home' : p.awayWin > p.homeWin ? 'away' : 'draw';

  return (
    <div className="card-sm" style={{ transition: 'border-color 0.2s', borderColor: open ? 'var(--teal)' : 'var(--border)', cursor: 'pointer' }} onClick={() => setOpen(v => !v)}>
      {/* League + time */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
        <span style={{ fontSize: '0.72rem', color: 'var(--soft-dim)' }}>{leagueFlag} {league}</span>
        <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>⏱ {kickoff}</span>
      </div>

      {/* Teams + Odds */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.5rem', marginBottom: '0.65rem' }}>
        {/* Home */}
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontWeight: dominant === 'home' ? 700 : 400, color: dominant === 'home' ? 'var(--white)' : 'var(--soft-dim)', fontSize: '0.88rem' }}>{home}</div>
          <div style={{ display: 'flex', gap: '3px', marginTop: '0.3rem' }}>
            {homeForm.map((r, i) => (
              <span key={i} style={{ width: 14, height: 14, borderRadius: '50%', background: FORM_DOT[r].color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.55rem', color: '#000', fontWeight: 700 }}>
                {FORM_DOT[r].label}
              </span>
            ))}
          </div>
        </div>

        {/* VS odds panel */}
        <div style={{ textAlign: 'center', background: 'var(--bg-input)', borderRadius: 8, padding: '0.4rem 0.6rem', minWidth: 80 }}>
          <div style={{ display: 'flex', justifyContent: 'space-around', fontSize: '0.78rem', fontWeight: 700, gap: '0.4rem' }}>
            <OddPill label="1" val={o.homeWin} />
            <OddPill label="X" val={o.draw}    />
            <OddPill label="2" val={o.awayWin} />
          </div>
          <div style={{ fontSize: '0.6rem', color: 'var(--muted)', marginTop: '0.25rem' }}>1 · X · 2</div>
        </div>

        {/* Away */}
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: dominant === 'away' ? 700 : 400, color: dominant === 'away' ? 'var(--white)' : 'var(--soft-dim)', fontSize: '0.88rem' }}>{away}</div>
          <div style={{ display: 'flex', gap: '3px', marginTop: '0.3rem', justifyContent: 'flex-end' }}>
            {awayForm.map((r, i) => (
              <span key={i} style={{ width: 14, height: 14, borderRadius: '50%', background: FORM_DOT[r].color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.55rem', color: '#000', fontWeight: 700 }}>
                {FORM_DOT[r].label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Win Probability Bars */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--muted)', marginBottom: '0.2rem' }}>
          <span>{p.homeWin}%</span>
          <span>Draw {p.draw}%</span>
          <span>{p.awayWin}%</span>
        </div>
        <div style={{ height: 5, borderRadius: 3, display: 'flex', overflow: 'hidden', gap: 1 }}>
          <div style={{ flex: p.homeWin, background: 'var(--blue)' }} />
          <div style={{ flex: p.draw,    background: 'var(--muted)' }} />
          <div style={{ flex: p.awayWin, background: 'var(--teal)' }} />
        </div>
      </div>

      {/* Expanded stats */}
      {open && (
        <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', animation: 'fadeSlideIn 0.2s ease' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '0.5rem' }}>
            <StatMini label="Over 1.5" val={`${p.over15}%`}  odds={o.over15} />
            <StatMini label="Over 2.5" val={`${p.over25}%`}  />
            <StatMini label="BTTS"     val={`${p.btts}%`}    />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.78rem' }}>
            <div style={{ background: 'var(--bg-input)', borderRadius: 8, padding: '0.5rem' }}>
              <div style={{ color: 'var(--muted)', marginBottom: '0.2rem' }}>H2H Record</div>
              <div style={{ fontWeight: 600 }}>{match.keyStats.h2hHomeWins}W · {match.keyStats.h2hDraws}D · {match.keyStats.h2hAwayWins}L for {home}</div>
            </div>
            <div style={{ background: 'var(--bg-input)', borderRadius: 8, padding: '0.5rem' }}>
              <div style={{ color: 'var(--muted)', marginBottom: '0.2rem' }}>Avg Goals</div>
              <div style={{ fontWeight: 600 }}>{home}: {match.homeAvgGoals} · {away}: {match.awayAvgGoals}</div>
            </div>
          </div>
          {match.injuries.length > 0 && (
            <div style={{ background: 'rgba(224,92,92,0.08)', border: '1px solid rgba(224,92,92,0.2)', borderRadius: 8, padding: '0.6rem 0.8rem', fontSize: '0.78rem' }}>
              <div style={{ color: 'var(--loss)', fontWeight: 600, marginBottom: '0.3rem' }}>🚑 Injury Report</div>
              {match.injuries.map((inj, i) => (
                <div key={i} style={{ color: 'var(--soft-dim)' }}>
                  <span style={{ color: 'var(--white)', fontWeight: 500 }}>{inj.player}</span> ({inj.team}) —
                  <span style={{ color: inj.status === 'Out' ? 'var(--loss)' : 'var(--pending)', fontWeight: 600 }}> {inj.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OddPill({ label, val }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <span style={{ color: 'var(--muted)', fontSize: '0.6rem' }}>{label}</span>
      <span style={{ color: 'var(--soft)', fontWeight: 700, fontSize: '0.8rem' }}>{val}</span>
    </div>
  );
}

function StatMini({ label, val, odds }) {
  return (
    <div style={{ background: 'var(--bg-input)', borderRadius: 8, padding: '0.5rem', textAlign: 'center', fontSize: '0.78rem' }}>
      <div style={{ color: 'var(--muted)', marginBottom: '0.2rem' }}>{label}</div>
      <div style={{ fontWeight: 700, color: 'var(--soft)' }}>{val}</div>
      {odds && <div style={{ fontSize: '0.68rem', color: 'var(--teal)' }}>{odds}x</div>}
    </div>
  );
}
