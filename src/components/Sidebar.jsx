import { NavLink } from 'react-router-dom';
import { useBets } from '../context/BetContext';

const NAV = [
  { to: '/analyzer', icon: '🔍', label: 'Analyzer' },
  { to: '/dashboard', icon: '📊', label: 'Dashboard' },
  { to: '/log',       icon: '📝', label: 'Bet Log' },
];

export default function Sidebar() {
  const { stats } = useBets();
  return (
    <aside className="sidebar">
      {/* Brand */}
      <div style={{ padding: '1.5rem 1.25rem 1rem', borderBottom: '1px solid var(--border)' }}>
        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: '1.25rem', color: 'var(--white)', letterSpacing: '-0.02em' }}>
          ⚽ Parlay
          <span style={{ color: 'var(--teal)' }}>Analyzer</span>
        </div>
        <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: '0.2rem' }}>AI-Powered Match Intelligence</div>
      </div>

      {/* Nav links */}
      <nav style={{ flex: 1, padding: '1rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        {NAV.map(({ to, icon, label }) => (
          <NavLink key={to} to={to} style={({ isActive }) => ({
            display: 'flex', alignItems: 'center', gap: '0.75rem',
            padding: '0.65rem 0.9rem', borderRadius: 'var(--radius)',
            fontWeight: isActive ? 600 : 400,
            color: isActive ? 'var(--white)' : 'var(--soft-dim)',
            background: isActive ? 'var(--blue)' : 'transparent',
            transition: 'var(--transition)',
          })}>
            <span style={{ fontSize: '1rem' }}>{icon}</span>
            <span>{label}</span>
            {label === 'Bet Log' && stats.pending > 0 && (
              <span style={{ marginLeft: 'auto', background: 'var(--pending)', color: '#000', borderRadius: '20px', fontSize: '0.7rem', padding: '0.1rem 0.5rem', fontWeight: 700 }}>
                {stats.pending}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Quick stats */}
      <div style={{ padding: '1rem', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={{ fontSize: '0.7rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.25rem' }}>Quick Stats</div>
        <StatRow label="Win Rate"  value={`${stats.winRate}%`} color={parseFloat(stats.winRate) >= 50 ? 'var(--win)' : 'var(--loss)'} />
        <StatRow label="ROI"       value={`${stats.roi}%`}     color={parseFloat(stats.roi) >= 0 ? 'var(--win)' : 'var(--loss)'} />
        <StatRow label="P&L"       value={`K${stats.profit}`}  color={parseFloat(stats.profit) >= 0 ? 'var(--win)' : 'var(--loss)'} />
        <StatRow label="Total Bets" value={stats.total}         color="var(--soft-dim)" />
      </div>
    </aside>
  );
}

function StatRow({ label, value, color }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{label}</span>
      <span style={{ fontSize: '0.85rem', fontWeight: 600, color }}>{value}</span>
    </div>
  );
}
