import { useBets } from '../context/BetContext';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid,
} from 'recharts';

const COLORS = ['#4caf7d', '#e05c5c', '#f0a500'];

export default function DashboardPage() {
  const { bets, stats } = useBets();

  // Monthly grouped data for bar chart
  const monthlyData = (() => {
    const map = {};
    bets.forEach(b => {
      const key = b.date ? b.date.slice(0, 7) : 'Unknown';
      if (!map[key]) map[key] = { month: key, wins: 0, losses: 0, staked: 0, returns: 0 };
      if (b.result === 'Win') { map[key].wins++; map[key].returns += b.odds * b.stake; }
      if (b.result === 'Loss') map[key].losses++;
      map[key].staked += Number(b.stake || 0);
    });
    return Object.values(map).sort((a, b) => a.month.localeCompare(b.month)).map(d => ({
      ...d,
      profit: parseFloat((d.returns - d.staked).toFixed(2)),
      month: d.month,
    }));
  })();

  // Cumulative P&L for line chart
  const cumulativeData = (() => {
    let running = 0;
    return bets
      .filter(b => b.result !== 'Pending')
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      .map((b, i) => {
        const pnl = b.result === 'Win' ? (b.odds - 1) * b.stake : -b.stake;
        running += pnl;
        return { bet: `Bet ${i + 1}`, pnl: parseFloat(running.toFixed(2)), date: b.date };
      });
  })();

  // Pie data
  const pieData = [
    { name: 'Wins',    value: stats.wins },
    { name: 'Losses',  value: stats.losses },
    { name: 'Pending', value: stats.pending },
  ].filter(d => d.value > 0);

  // Odds distribution
  const oddsData = (() => {
    const buckets = { '1-2': 0, '2-3': 0, '3-5': 0, '5-7': 0, '7+': 0 };
    bets.forEach(b => {
      const o = b.odds;
      if (o < 2) buckets['1-2']++;
      else if (o < 3) buckets['2-3']++;
      else if (o < 5) buckets['3-5']++;
      else if (o < 7) buckets['5-7']++;
      else buckets['7+']++;
    });
    return Object.entries(buckets).map(([range, count]) => ({ range, count }));
  })();

  const empty = bets.length === 0;

  return (
    <div>
      <div style={{ marginBottom: '1.75rem' }}>
        <h1 style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: '1.8rem', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>Dashboard</h1>
        <p style={{ color: 'var(--soft-dim)', fontSize: '0.875rem' }}>Performance overview across all tracked parlays.</p>
      </div>

      {/* Main stat cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', marginBottom: '1.75rem' }}>
        <BigStat label="Win Rate"    value={`${stats.winRate}%`} sub={`${stats.wins}W · ${stats.losses}L`} color={parseFloat(stats.winRate) >= 50 ? 'var(--win)' : 'var(--loss)'} />
        <BigStat label="ROI"         value={`${stats.roi}%`}     sub="Return on Investment"  color={parseFloat(stats.roi) >= 0 ? 'var(--win)' : 'var(--loss)'} />
        <BigStat label="Total P&L"   value={`K${stats.profit}`}  sub={`Staked K${stats.staked}`} color={parseFloat(stats.profit) >= 0 ? 'var(--win)' : 'var(--loss)'} />
        <BigStat label="Total Bets"  value={stats.total}         sub={`${stats.pending} pending`} color="var(--soft)" />
      </div>

      {empty ? (
        <div className="card" style={{ textAlign: 'center', padding: '4rem', color: 'var(--muted)' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>📊</div>
          <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '1.2rem', marginBottom: '0.5rem' }}>No data yet</div>
          <div style={{ fontSize: '0.875rem' }}>Log some bets in the Bet Log to see your performance charts here.</div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(400px, 100%), 1fr))', gap: '1.25rem' }}>

          {/* Cumulative P&L */}
          {cumulativeData.length > 0 && (
            <div className="card">
              <ChartTitle>Cumulative P&L</ChartTitle>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={cumulativeData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#22282D" />
                  <XAxis dataKey="bet" tick={{ fill: '#8B959E', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#8B959E', fontSize: 11 }} tickFormatter={v => `K${v}`} />
                  <Tooltip contentStyle={{ background: '#161A1D', border: '1px solid #2E353B', borderRadius: 8 }} labelStyle={{ color: '#ECEFF1' }} formatter={v => [`K${v}`, 'P&L']} />
                  <Line type="monotone" dataKey="pnl" stroke="#C6F432" strokeWidth={2.5} dot={{ fill: '#C6F432', r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Monthly Wins vs Losses */}
          {monthlyData.length > 0 && (
            <div className="card">
              <ChartTitle>Monthly Results</ChartTitle>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#22282D" />
                  <XAxis dataKey="month" tick={{ fill: '#8B959E', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#8B959E', fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: '#161A1D', border: '1px solid #2E353B', borderRadius: 8 }} labelStyle={{ color: '#ECEFF1' }} />
                  <Legend wrapperStyle={{ color: '#AEB7BF', fontSize: 12 }} />
                  <Bar dataKey="wins"   fill="#4caf7d" name="Wins"   radius={[4,4,0,0]} />
                  <Bar dataKey="losses" fill="#e05c5c" name="Losses" radius={[4,4,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Win/Loss/Pending Pie */}
          {pieData.length > 0 && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
              <ChartTitle>Outcome Breakdown</ChartTitle>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={85} paddingAngle={3} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={{ stroke: '#555' }}>
                    {pieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: '#161A1D', border: '1px solid #2E353B', borderRadius: 8 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Monthly Profit */}
          {monthlyData.some(d => d.profit !== 0) && (
            <div className="card">
              <ChartTitle>Monthly Profit/Loss</ChartTitle>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#22282D" />
                  <XAxis dataKey="month" tick={{ fill: '#8B959E', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#8B959E', fontSize: 11 }} tickFormatter={v => `K${v}`} />
                  <Tooltip contentStyle={{ background: '#161A1D', border: '1px solid #2E353B', borderRadius: 8 }} formatter={v => [`K${v}`, 'Profit']} />
                  <Bar dataKey="profit" name="Profit" radius={[4,4,0,0]}
                    fill="#1c5d99"
                    label={false}>
                    {monthlyData.map((entry, i) => (
                      <Cell key={i} fill={entry.profit >= 0 ? '#4caf7d' : '#e05c5c'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Odds Distribution */}
          <div className="card">
            <ChartTitle>Odds Distribution</ChartTitle>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={oddsData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#22282D" />
                <XAxis dataKey="range" tick={{ fill: '#8B959E', fontSize: 11 }} />
                <YAxis tick={{ fill: '#8B959E', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#161A1D', border: '1px solid #2E353B', borderRadius: 8 }} />
                <Bar dataKey="count" fill="#1c5d99" name="Bets" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Recent bets table */}
          <div className="card" style={{ gridColumn: '1 / -1' }}>
            <ChartTitle>Recent Bets</ChartTitle>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Date', 'Description', 'Odds', 'Stake', 'Return', 'P&L', 'Result'].map(h => (
                      <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: 'var(--muted)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bets.slice().reverse().slice(0, 10).map(bet => {
                    const ret    = (bet.odds * bet.stake).toFixed(2);
                    const pnl    = bet.result === 'Win' ? ((bet.odds - 1) * bet.stake).toFixed(2) : bet.result === 'Loss' ? (-bet.stake).toFixed(2) : '—';
                    const pnlNum = parseFloat(pnl);
                    return (
                      <tr key={bet.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '0.6rem 0.75rem', color: 'var(--muted)' }}>{bet.date}</td>
                        <td style={{ padding: '0.6rem 0.75rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bet.description}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: 'var(--soft)', fontWeight: 600 }}>{bet.odds}x</td>
                        <td style={{ padding: '0.6rem 0.75rem' }}>K{bet.stake}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: 'var(--teal)' }}>K{ret}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: isNaN(pnlNum) ? 'var(--muted)' : pnlNum >= 0 ? 'var(--win)' : 'var(--loss)', fontWeight: 600 }}>
                          {isNaN(pnlNum) ? pnl : `${pnlNum >= 0 ? '+' : ''}K${pnl}`}
                        </td>
                        <td style={{ padding: '0.6rem 0.75rem' }}>
                          <span className={`badge badge-${bet.result === 'Win' ? 'win' : bet.result === 'Loss' ? 'loss' : 'pend'}`}>
                            {bet.result}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BigStat({ label, value, sub, color }) {
  return (
    <div className="card" style={{ padding: '1.25rem', textAlign: 'center' }}>
      <div style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: '1.7rem', color, letterSpacing: '-0.02em' }}>{value}</div>
      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--soft-dim)', margin: '0.25rem 0 0.2rem' }}>{label}</div>
      <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>{sub}</div>
    </div>
  );
}

function ChartTitle({ children }) {
  return <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '1rem', color: 'var(--soft)' }}>{children}</div>;
}
