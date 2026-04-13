import { useState } from 'react';
import { useBets } from '../context/BetContext';

export default function ParlayCard({ parlay, index }) {
  const { addBet } = useBets();
  const [expanded, setExpanded] = useState(index === 0);
  const [stakeInput, setStakeInput] = useState('');
  const [logged, setLogged] = useState(false);

  const prob = parseFloat(parlay.estProb);
  const probColor = prob >= 25 ? 'var(--win)' : prob >= 15 ? 'var(--pending)' : 'var(--loss)';

  function handleLog() {
    if (!stakeInput) return;
    addBet({
      description: `${parlay.title} (${parlay.legs} legs)`,
      selections:  parlay.selections.map(s => `${s.match} – ${s.type}`).join(' | '),
      odds:        parlay.totalOdds,
      stake:       parseFloat(stakeInput),
      result:      'Pending',
      date:        new Date().toISOString().slice(0, 10),
    });
    setLogged(true);
    setStakeInput('');
    setTimeout(() => setLogged(false), 3000);
  }

  return (
    <div className="card animate-in" style={{ animationDelay: `${index * 0.08}s`, borderTop: `3px solid ${parlay.color}` }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
        <div>
          <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '1.05rem', marginBottom: '0.25rem' }}>
            {parlay.title}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{parlay.subtitle}</div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span className="badge badge-blue">{parlay.legs} Legs</span>
          {parlay.inOddsWindow
            ? <span className="badge badge-teal">✅ 4–7x Range</span>
            : <span className="badge badge-pend">⚠️ {parlay.totalOdds}x</span>
          }
          <button className="btn btn-ghost" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setExpanded(e => !e)}>
            {expanded ? '▲ Hide' : '▼ Show'}
          </button>
        </div>
      </div>

      {/* Key Metrics Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1rem' }}>
        <MetricBox label="Total Odds" value={parlay.totalOdds} suffix="x" highlight />
        <MetricBox label="Est. Prob." value={`${parlay.estProb}%`} color={probColor} />
        <MetricBox label="Min Stake" value="K10" note={`→ K${(10 * parlay.totalOdds).toFixed(0)} return`} />
      </div>

      {/* Selections */}
      {expanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: '1rem' }}>
          {parlay.selections.map((sel, i) => (
            <SelectionRow key={i} sel={sel} idx={i} />
          ))}
        </div>
      )}

      {/* Log to Bet Panel */}
      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: '0.9rem', marginTop: '0.5rem' }}>
        <input
          type="number" min="1" placeholder="Stake (K)"
          value={stakeInput}
          onChange={e => setStakeInput(e.target.value)}
          className="form-input"
          style={{ maxWidth: '130px' }}
        />
        {stakeInput && (
          <span style={{ fontSize: '0.82rem', color: 'var(--teal)', whiteSpace: 'nowrap' }}>
          → K{(parseFloat(stakeInput || 0) * parlay.totalOdds).toFixed(2)} return
          </span>
        )}
        <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={handleLog}>
          {logged ? '✅ Logged!' : '📝 Log Bet'}
        </button>
      </div>
    </div>
  );
}

function MetricBox({ label, value, suffix = '', color, note, highlight }) {
  return (
    <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius)', padding: '0.75rem', textAlign: 'center' }}>
      <div style={{ fontSize: '0.7rem', color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '1.2rem', color: color || (highlight ? 'var(--soft)' : 'var(--white)') }}>
        {value}{suffix}
      </div>
      {note && <div style={{ fontSize: '0.7rem', color: 'var(--teal)', marginTop: '0.2rem' }}>{note}</div>}
    </div>
  );
}

function SelectionRow({ sel, idx }) {
  return (
    <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius)', padding: '0.85rem 1rem', borderLeft: '3px solid var(--teal)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
        <div>
          <span style={{ fontSize: '0.72rem', color: 'var(--muted)', marginRight: '0.5rem' }}>
            {sel.leagueFlag} {sel.league}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--soft-dim)' }}>
            {sel.date} · {sel.kickoff}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          <span className="badge badge-teal" style={{ fontSize: '0.7rem' }}>{sel.type}</span>
          <span style={{ fontFamily: 'var(--font-head)', fontWeight: 700, color: 'var(--soft)', fontSize: '0.95rem' }}>{sel.odds}x</span>
        </div>
      </div>
      <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.35rem' }}>{sel.match}</div>

      {/* Probability bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
        <div className="prob-bar-wrap" style={{ flex: 1 }}>
          <div className="prob-bar" style={{ width: `${sel.prob}%`, background: sel.prob >= 75 ? 'var(--win)' : sel.prob >= 65 ? 'var(--teal)' : 'var(--pending)' }} />
        </div>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--soft-dim)', whiteSpace: 'nowrap' }}>{sel.prob}%</span>
      </div>

      <div style={{ fontSize: '0.78rem', color: 'var(--soft-dim)', lineHeight: 1.5 }}>
        💡 {sel.reason}
      </div>
      <div style={{ fontSize: '0.74rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
        📈 {sel.stats}
      </div>
    </div>
  );
}
