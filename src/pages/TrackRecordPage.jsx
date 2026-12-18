import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid, ReferenceLine,
} from 'recharts';
import { useBets } from '../context/BetContext';

// Two series only, checked with the dataviz palette validator on the
// dark card surface (#161A1D): lightness band, CVD separation, contrast.
const SAID = '#5B8DEF';   // what the app said would happen
const WON  = '#7FA81E';   // what actually happened

const MARKET = {
  home_win: 'Home win', away_win: 'Away win', draw: 'Draw',
  dc_home: 'Home or draw', dc_away: 'Away or draw', dc_12: 'Either team wins',
  over15: 'Over 1.5 goals', under15: 'Under 1.5 goals', over25: 'Over 2.5 goals', under25: 'Under 2.5 goals',
  over35: 'Over 3.5 goals', under35: 'Under 3.5 goals', btts: 'Both score', btts_no: 'Not both score',
  home_o05: 'Home scores', home_o15: 'Home 2+ goals', away_o05: 'Away scores', away_o15: 'Away 2+ goals',
};

const pct = v => (v == null ? '–' : `${(+v).toFixed(1)}%`);
const signed = v => (v == null ? '–' : `${v > 0 ? '+' : ''}${(+v).toFixed(1)}%`);
const fmtInt = v => (v ?? 0).toLocaleString('en-US');
const fmtDate = iso => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');

const tooltipStyle = { background: '#1E2327', border: '1px solid #2E353B', borderRadius: 10, fontSize: 12 };
const axisTick = { fill: '#8B959E', fontSize: 11 };

export default function TrackRecordPage() {
  const [view, setView] = useState('app');
  return (
    <div style={{ color: 'var(--white)', maxWidth: 980 }}>
      <header style={{ marginBottom: 16 }}>
        <div className="brand mobile-brand"><img src="/logo.svg" alt="" width="26" height="26" />Parlay<span>Analyzer</span></div>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>Track record</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)', lineHeight: '19px' }}>
          Did the picks actually land as often as the app said they would?
        </p>
      </header>
      <div className="seg" role="tablist" aria-label="Whose record" style={{ marginBottom: 16 }}>
        <button role="tab" aria-selected={view === 'app'} onClick={() => setView('app')}>The app's picks</button>
        <button role="tab" aria-selected={view === 'mine'} onClick={() => setView('mine')}>Your bets</button>
      </div>
      {view === 'app' ? <AppRecord /> : <MyRecord />}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  The app's picks: backtest built weekly by model/track.mjs
// ═════════════════════════════════════════════════════════════
function AppRecord() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetch('/data/track-record.json')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setData, e => setError(e.message));
  }, []);

  if (error) return <Empty title="Track record unavailable" text={`Could not load it (${error}). Try again in a minute.`} />;
  if (!data) return <div className="skeleton" style={{ height: 320 }} />;

  const top = data.topPick, all = data.allPicks, v = data.versus.result, ou = data.versus.over25, val = data.value;
  const gap = top.hitRate - top.predicted;
  const calib = data.calibration.map(c => ({ ...c, label: c.bucket.replace('%+', 's') }));
  // Weeks with very few picks (season start, the current part-week) swing wildly
  const weekly = data.weekly.filter(w => w.picks >= 20).map(w => ({
    ...w, label: fmtDate(w.week),
    said: +(w.expected / w.picks * 100).toFixed(1), rate: +(w.won / w.picks * 100).toFixed(1),
  }));
  const markets = Object.entries(data.allByMarket);
  const bookBetter = v.bookLogLoss < v.modelLogLoss;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: '0 2px', fontSize: 13, color: 'var(--soft-dim)', lineHeight: '20px' }}>
        Every finished match since <strong>{fmtDate(data.from)} {data.from.slice(0, 4)}</strong>, {fmtInt(data.matches)} in all.
        The model was trained only on games before that date, so none of these results were known to it.
        Picks are rebuilt exactly as the app would have shown them before kick-off.
      </p>

      <div className="tr-stats">
        <Stat label="Top pick per match won" value={pct(top.hitRate)} sub={`${fmtInt(top.won)} of ${fmtInt(top.picks)} matches`} />
        <Stat label="The app said" value={pct(top.predicted)}
              sub={Math.abs(gap) <= 2 ? 'On target: chances are honest' : gap > 0 ? `Picks did ${gap.toFixed(1)} pts better than said` : `Picks did ${(-gap).toFixed(1)} pts worse than said`} />
        <Stat label="Every suggested pick" value={pct(all.hitRate)} sub={`${fmtInt(all.picks)} picks · said ${pct(all.predicted)}`} />
      </div>

      <section className="card" aria-labelledby="calib-h">
        <h2 id="calib-h" className="tr-h">Said vs won, by how sure the app was</h2>
        <p className="tr-sub">If the chances are honest, each pair of bars matches: picks rated 80% should win about 80% of the time.</p>
        <div style={{ height: 230 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={calib} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barGap={2} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="#22282D" />
              <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={axisTick} axisLine={false} tickLine={false} unit="%" />
              <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#ECEFF1' }} itemStyle={{ color: '#DDE2E6' }}
                       cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(val, name) => [`${val}%`, name]}
                       labelFormatter={l => `Picks rated ${l.replace('s', '–' + (parseInt(l, 10) + 9))}%`} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#AEB7BF' }} iconType="circle" iconSize={8} />
              <Bar dataKey="predicted" name="App said" fill={SAID} radius={[4, 4, 0, 0]} />
              <Bar dataKey="hitRate" name="Actually won" fill={WON} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <table className="tr-table" aria-label="Said vs won by confidence">
          <thead><tr><th>Rated</th><th>Picks</th><th>Said</th><th>Won</th></tr></thead>
          <tbody>{data.calibration.map(c => (
            <tr key={c.bucket}><td>{c.bucket}</td><td>{fmtInt(c.picks)}</td><td>{pct(c.predicted)}</td><td>{pct(c.hitRate)}</td></tr>
          ))}</tbody>
        </table>
      </section>

      <section className="card" aria-labelledby="mkt-h">
        <h2 id="mkt-h" className="tr-h">By market</h2>
        <p className="tr-sub">Return is profit per K100 staked, counted only on picks with a real bookmaker price. Picks priced by the model have no return to measure.</p>
        <div style={{ overflowX: 'auto' }}>
          <table className="tr-table">
            <thead><tr><th>Market</th><th>Picks</th><th>Said</th><th>Won</th><th>Return</th></tr></thead>
            <tbody>{markets.map(([type, m]) => (
              <tr key={type}>
                <td>{MARKET[type] || type}</td><td>{fmtInt(m.picks)}</td><td>{pct(m.predicted)}</td><td>{pct(m.hitRate)}</td>
                <td style={{ color: m.roi == null ? 'var(--muted)' : m.roi >= 0 ? 'var(--win)' : 'var(--loss)' }}>
                  {m.roi == null ? '–' : <span title={`${fmtInt(m.quotedPicks)} picks with a bookmaker price`}>{signed(m.roi)}</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="card" aria-labelledby="vs-h">
        <h2 id="vs-h" className="tr-h">Model vs bookmaker</h2>
        <p className="tr-sub">
          {fmtInt(v.matches)} matches with DraftKings prices. Log loss scores how well chances matched results: lower is better.
        </p>
        <div className="tr-stats" style={{ marginTop: 10 }}>
          <Stat label="Match result: model" value={v.modelLogLoss?.toFixed(3)} sub={`Called the result ${pct(v.modelAccuracy)}`} small />
          <Stat label="Match result: bookmaker" value={v.bookLogLoss?.toFixed(3)} sub={`Called the result ${pct(v.bookAccuracy)}`} small />
          <Stat label="Over 2.5: model vs book" value={`${ou.modelLogLoss?.toFixed(3)} / ${ou.bookLogLoss?.toFixed(3)}`} sub={`${fmtInt(ou.matches)} matches`} small />
        </div>
        <div className="tr-note">
          {bookBetter
            ? <>The bookmaker is still sharper than the model, so the app uses <strong>bookmaker prices wherever they exist</strong>. The model prices the markets bookmakers don't quote here (Over 1.5, double chance, team goals, both teams to score) and tells you when it disagrees.</>
            : <>The model has matched the bookmaker on match results so far. The app still uses bookmaker prices first.</>}
        </div>
        <div className="tr-note" style={{ borderColor: val.roi < 0 ? 'rgba(255,107,97,0.35)' : 'var(--border-hi)' }}>
          <strong>When the model disagrees.</strong> {fmtInt(val.picks)} times the model rated an outcome 5+ points above the bookmaker.
          Backing all of those won {pct(val.hitRate)} (the model said {pct(val.predicted)}) and returned <strong style={{ color: val.roi >= 0 ? 'var(--win)' : 'var(--loss)' }}>{signed(val.roi)}</strong>.
          {val.roi < 0 ? ' So far that is not an edge: treat "model is higher" as a second opinion, not a reason to bet.' : ''}
        </div>
      </section>

      {weekly.length > 1 && (
        <section className="card" aria-labelledby="wk-h">
          <h2 id="wk-h" className="tr-h">Week by week</h2>
          <p className="tr-sub">Share of top picks that won each week, against the share the app expected. Weeks with under 20 picks are left out.</p>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weekly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#22282D" />
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis domain={[50, 100]} ticks={[50, 60, 70, 80, 90, 100]} tick={axisTick} axisLine={false} tickLine={false} unit="%" />
                <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#ECEFF1' }} itemStyle={{ color: '#DDE2E6' }}
                         labelFormatter={(l, p) => `Week of ${l}${p?.[0] ? ` · ${p[0].payload.won} of ${p[0].payload.picks} won` : ''}`}
                         formatter={(val, name) => [`${val}%`, name]} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#AEB7BF' }} iconType="circle" iconSize={8} />
                <Line type="monotone" dataKey="said" name="App said" stroke={SAID} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey="rate" name="Actually won" stroke={WON} strokeWidth={2} dot={{ r: 3, fill: WON, strokeWidth: 0 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="rc-h">
        <h2 id="rc-h" className="tr-h">Latest top picks</h2>
        <ul className="tr-list">
          {data.recent.slice(0, 25).map((r, i) => (
            <li key={i}>
              <span className={r.won ? 'tr-mark won' : 'tr-mark lost'} aria-label={r.won ? 'Won' : 'Lost'}>{r.won ? '✓' : '✗'}</span>
              <span className="tr-match">
                <span>{r.home} v {r.away}</span>
                <small>{fmtDate(r.date)} · {r.league} · {r.pick} · {Math.round(r.prob)}%</small>
              </span>
              <span className="num tr-score">{r.score}</span>
            </li>
          ))}
        </ul>
      </section>

      <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: '18px', margin: '4px 2px 0' }}>
        Updated {new Date(data.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, results through {fmtDate(data.to)}.
        Ratings and this record refresh twice a week. Prices are DraftKings' last line on ESPN, close to kick-off, so the odds you get may differ.
        Past hit rates don't guarantee future ones.
      </p>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  Your bets: from the Bet log (localStorage), auto-settled
// ═════════════════════════════════════════════════════════════
function MyRecord() {
  const { bets, stats } = useBets();
  if (!bets.length) {
    return <Empty title="No tickets yet" text={<>Build a ticket on <Link to="/analyzer" style={{ color: 'var(--accent)' }}>Matches</Link>, then tap Log bet in the slip. It settles itself after full time and shows up here.</>} />;
  }
  const none = stats.wins + stats.losses === 0;
  const legs = bets.flatMap(b => (b.legs || []).filter(l => l.status === 'won' || l.status === 'lost'));
  const legWon = legs.filter(l => l.status === 'won').length;
  const legSaid = legs.length ? legs.reduce((s, l) => s + (+l.confidence || 0), 0) / legs.length : null;
  const auto = bets.filter(b => b.autoSettled).length;

  let running = 0;
  const pnl = bets.filter(b => b.result !== 'Pending')
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id))
    .map((b, i) => {
      running += b.result === 'Win' ? (b.odds - 1) * b.stake : -b.stake;
      return { n: i + 1, date: b.date, pnl: +running.toFixed(2) };
    });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="tr-stats">
        <Stat label="Tickets won" value={none ? '–' : `${stats.winRate}%`} sub={`${stats.wins} won · ${stats.losses} lost · ${stats.pending} pending`} />
        <Stat label="Profit / loss" value={`K${stats.profit}`} sub={`Staked K${stats.staked}`} tone={none ? undefined : +stats.profit >= 0} />
        <Stat label="Return on stakes" value={none ? '–' : `${stats.roi}%`} sub={auto ? `${auto} settled automatically` : 'Settled by hand so far'} tone={none ? undefined : +stats.roi >= 0} />
      </div>

      {legs.length > 0 && (
        <section className="card">
          <h2 className="tr-h">Your legs</h2>
          <p className="tr-sub" style={{ marginBottom: 0 }}>
            {legWon} of {legs.length} legs won ({pct(legWon / legs.length * 100)}). The app gave them {pct(legSaid)} on average.
            {legs.length < 30 ? ' Still a small sample: give it a few weeks.' : ''}
          </p>
        </section>
      )}

      {pnl.length > 1 && (
        <section className="card">
          <h2 className="tr-h">Profit over time</h2>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={pnl} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#22282D" />
                <XAxis dataKey="n" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={t => `${t < 0 ? '−' : ''}K${Math.abs(t)}`} width={52} />
                <ReferenceLine y={0} stroke="#2E353B" />
                <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#ECEFF1' }} itemStyle={{ color: '#DDE2E6' }}
                         labelFormatter={(n, p) => `Ticket ${n}${p?.[0]?.payload?.date ? ` · ${p[0].payload.date}` : ''}`}
                         formatter={val => [`K${val}`, 'Running P&L']} />
                <Line type="monotone" dataKey="pnl" stroke={SAID} strokeWidth={2} dot={{ r: 3, fill: SAID, strokeWidth: 0 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 2px' }}>
        Tickets logged from the slip settle themselves from ESPN's full-time score. Tickets imported or typed in by hand need their result set in the <Link to="/log" style={{ color: 'var(--accent)' }}>Bet log</Link>.
      </p>
    </div>
  );
}

function Stat({ label, value, sub, tone, small }) {
  const color = tone === undefined ? 'var(--white)' : tone ? 'var(--win)' : 'var(--loss)';
  return (
    <div className="tr-stat">
      <div className="tr-stat-label">{label}</div>
      <div className="num" style={{ fontSize: small ? 20 : 26, fontWeight: 700, letterSpacing: '-0.02em', color }}>{value}</div>
      {sub && <div className="tr-stat-sub">{sub}</div>}
    </div>
  );
}

function Empty({ title, text }) {
  return (
    <div className="card" style={{ padding: '40px 20px', textAlign: 'center' }}>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{title}</div>
      <p style={{ margin: '6px auto 0', maxWidth: 340, fontSize: 13, lineHeight: '19px', color: 'var(--muted)' }}>{text}</p>
    </div>
  );
}
