import { NavLink } from 'react-router-dom';
import { useBets } from '../context/BetContext';
import { IconBall, IconChart, IconLog } from './Icons';

const NAV = [
  { to: '/analyzer',  Icon: IconBall,  label: 'Matches' },
  { to: '/log',       Icon: IconLog,   label: 'Bet log' },
  { to: '/dashboard', Icon: IconChart, label: 'Stats' },
];

// Desktop: left rail with quick stats. Phone: fixed bottom tab bar.
export default function Sidebar() {
  const { stats } = useBets();
  const none = stats.total === 0;
  const cls = ({ isActive }) => (isActive ? 'active' : '');
  const badge = (label) => label === 'Bet log' && stats.pending > 0
    ? <span className="nav-badge">{stats.pending}</span> : null;

  return (
    <>
      <aside className="rail">
        <div className="brand"><img src="/logo.svg" alt="" width="28" height="28" />Parlay<span>Analyzer</span></div>
        <nav aria-label="Main" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {NAV.map(({ to, Icon, label }) => (
            <NavLink key={to} to={to} className={a => `nav-link ${cls(a)}`}>
              <Icon size={18} /><span>{label}</span>{badge(label)}
            </NavLink>
          ))}
        </nav>
        <section className="rail-stats" aria-label="Quick stats">
          <h2>Your record</h2>
          <StatRow label="Win rate" value={`${stats.winRate}%`} good={none ? undefined : parseFloat(stats.winRate) >= 50} />
          <StatRow label="ROI"      value={`${stats.roi}%`}     good={none ? undefined : parseFloat(stats.roi) >= 0} />
          <StatRow label="P&L"      value={`K${stats.profit}`}  good={none ? undefined : parseFloat(stats.profit) >= 0} />
          <StatRow label="Tickets"  value={stats.total} />
        </section>
      </aside>

      <nav className="tabbar" aria-label="Main">
        {NAV.map(({ to, Icon, label }) => (
          <NavLink key={to} to={to} className={cls}>
            <Icon size={22} /><span>{label}</span>{badge(label)}
          </NavLink>
        ))}
      </nav>
    </>
  );
}

function StatRow({ label, value, good }) {
  const color = good === undefined ? 'var(--soft-dim)' : good ? 'var(--win)' : 'var(--loss)';
  return (
    <div className="rail-stat"><span>{label}</span><strong style={{ color }}>{value}</strong></div>
  );
}
