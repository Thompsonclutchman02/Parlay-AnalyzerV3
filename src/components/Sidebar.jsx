import { useEffect, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useBets } from '../context/BetContext';
import { IconBall, IconChart, IconLog, IconStar } from './Icons';

const NAV = [
  { to: '/analyzer',  Icon: IconBall,  label: 'Matches' },
  { to: '/favourites', Icon: IconStar, label: 'Favourites' },
  { to: '/log',       Icon: IconLog,   label: 'Bet log' },
  { to: '/track-record', Icon: IconChart, label: 'Track record' },
];

// Desktop: left rail with quick stats. Phone: fixed bottom tab bar.
export default function Sidebar() {
  const { stats } = useBets();
  const none = stats.total === 0;
  const [app, setApp] = useState(null);   // the app's own record (backtest)
  useEffect(() => {
    fetch('/data/track-record.json').then(r => (r.ok ? r.json() : null)).then(d => setApp(d?.topPick || null), () => {});
  }, []);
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
        <section className="rail-stats" aria-label="Track record">
          <h2>Track record</h2>
          {app && <>
            <StatRow label="App's top picks won" value={`${app.hitRate}%`} />
            <StatRow label="App said"            value={`${app.predicted}%`} />
          </>}
          <StatRow label="Your tickets won" value={none ? '–' : `${stats.winRate}%`} good={none ? undefined : parseFloat(stats.winRate) >= 50} />
          <StatRow label="Your P&L"         value={`K${stats.profit}`}  good={none ? undefined : parseFloat(stats.profit) >= 0} />
          <Link to="/track-record" className="rail-more">See the full record →</Link>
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
