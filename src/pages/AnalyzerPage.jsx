import { useState, useEffect, useRef } from 'react';
import { SlipPanel, SlipSheet } from '../components/Slip';
import MarketPicker from '../components/MarketPicker';
import { allMarkets } from '../utils/markets';
import { useFavs } from '../context/FavContext';
import TeamSearch from '../components/TeamSearch';
import { IconPlus, IconCheck, IconChevron, IconRefresh, IconAlert, IconCalendar, IconStar } from '../components/Icons';

// toLocaleDateString('en-CA') always returns YYYY-MM-DD in the browser's LOCAL timezone.
// The previous new Date().toISOString().slice(0,10) returned UTC date, which in UTC+2
// (Lusaka) means after midnight local time the app would show yesterday's matches.
const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString('en-CA'); // YYYY-MM-DD, local tz
};

const fmt1  = v => (v != null && !isNaN(+v)) ? (+v).toFixed(1) : null;
const fmt2  = v => (v != null && !isNaN(+v)) ? (+v).toFixed(2) : '–';
// Estimated prices (our model, not a bookmaker quote) get a "≈" prefix
const odd2  = (v, est) => `${est ? '≈' : ''}${fmt2(v)}`;
const EST_TIP = 'Estimated from our model: no bookmaker quote. Check the real price on SportyBet.';

// Kick-off in the viewer's own time zone
const kickoffLocal = m => {
  if (!m.kickoffISO) return `${m.date} · ${m.kickoff} UTC`;
  const d = new Date(m.kickoffISO);
  return d.toLocaleString([], { weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' });
};
const pct   = v => (v != null && !isNaN(+v)) ? `${(+v).toFixed(1)}%` : null;

const LEAGUES = [
  { id:'ALL',   label:'All leagues' },
  { id:'PL',    label:'Premier League' },
  { id:'UCL',   label:'Champions League' },
  { id:'UEL',   label:'Europa League' },
  { id:'CONF',  label:'Conference League' },
  { id:'LL',    label:'La Liga' },
  { id:'BL',    label:'Bundesliga' },
  { id:'L1',    label:'Ligue 1' },
  { id:'SA',    label:'Serie A' },
  { id:'EL',    label:'Eredivisie' },
  { id:'POR',   label:'Primeira Liga' },
  { id:'CHAMP', label:'Championship' },
  { id:'SPL',   label:'Scottish Prem' },
  { id:'BEL',   label:'Belgian Pro League' },
  { id:'TUR',   label:'Süper Lig' },
];

const C = {
  bg:'#0E1113', card:'#161A1D', border:'#22282D', panel:'#121618',
  muted:'#8B959E', subtle:'#AEB7BF', text:'#ECEFF1',
  blue:'#2E353B', teal:'#C6F432', green:'#6FD394',
  yellow:'#F5B83D', red:'#FF6B61', accent:'#DDE2E6', espn:'#E0453A',
};
const card = (x={}) => ({ background:C.card, border:`1px solid ${C.border}`, borderRadius:10, ...x });

// ── Small atoms ───────────────────────────────────────────────
function FB({ r }) {
  const bg = r==='W'?C.green:r==='D'?C.yellow:r==='L'?C.red:C.muted;
  return <span style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:26, height:26, borderRadius:5, background:bg, color:'#0E1113', fontSize:12, fontWeight:700, flexShrink:0 }}>{r}</span>;
}

function GP({ n, type }) {
  const s = type==='scored';
  const bg    = s?(n>=2?'#14532d':n===1?'#1a3a20':'#1e2330'):(n>=2?'#4c1d1d':n===1?'#3b1515':'#1e2330');
  const color = s?(n>=2?C.green:n===1?'#86efac':C.muted):(n>=2?C.red:n===1?'#fca5a5':C.muted);
  return <span style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:26, height:26, borderRadius:6, background:bg, color, fontSize:12, fontWeight:800, border:`1px solid ${color}44` }}>{n}</span>;
}

function ConfBar({ value }) {
  const p = Math.min(100, value||0), c = p>=75?C.green:p>=65?C.teal:C.yellow;
  return (
    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
      <div style={{ flex:1, height:6, background:'#21262d', borderRadius:3 }}>
        <div style={{ width:`${p}%`, height:'100%', background:c, borderRadius:3 }} />
      </div>
      <span style={{ fontSize:12, fontWeight:700, color:c, width:38, textAlign:'right' }}>{p}%</span>
    </div>
  );
}

function Tag({ label, color=C.muted, small }) {
  return <span style={{ fontSize:small?9:10, fontWeight:700, color, border:`1px solid ${color}55`, padding:small?'1px 4px':'2px 7px', borderRadius:4, whiteSpace:'nowrap' }}>{label}</span>;
}

function Div() { return <div style={{ height:1, background:C.border, margin:'12px 0' }} />; }

// ── Stat row ──────────────────────────────────────────────────
function SR({ label, val, hi, children }) {
  if (!children && (val === null || val === undefined || val === '')) return null;
  return (
    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'5px 0', borderBottom:`1px solid ${C.border}` }}>
      <span style={{ fontSize:13, color:C.muted }}>{label}</span>
      {children
        ? <div style={{ display:'flex', gap:3 }}>{children}</div>
        : <span className="num" style={{ fontSize:14, fontWeight:600, color:hi?C.teal:C.text }}>{val}</span>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  TeamPanel  — uses homeTeamStats / awayTeamStats from server
// ═════════════════════════════════════════════════════════════
function TeamPanel({ stats: rawStats, role, team }) {
  const { isTeam, toggleTeam } = useFavs();
  // Show every last-5 list oldest → latest, whichever order ESPN sent
  const stats = (() => {
    const d = rawStats?.last5Details || [];
    if (d.length < 2 || !d[0].date || !d[d.length - 1].date || d[0].date <= d[d.length - 1].date) return rawStats;
    const r = a => (Array.isArray(a) ? a.slice().reverse() : a);
    return { ...rawStats, last5Details: r(d), last5Results: r(rawStats.last5Results),
             last5GoalsScored: r(rawStats.last5GoalsScored), last5GoalsConceded: r(rawStats.last5GoalsConceded) };
  })();
  if (!stats) return (
    <div style={{ flex:1, textAlign:'center', padding:'20px 0' }}>
      <span style={{ fontSize:11, color:C.muted, fontStyle:'italic' }}>No ESPN data</span>
    </div>
  );

  const isHome = role==='home';
  const rec    = stats.seasonRecord;
  const hasMatchStats = stats.shots != null || stats.possession != null;

  return (
    <div style={{ flex:1, minWidth:0 }}>

      {/* Team header */}
      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:12 }}>
        <span style={{ fontSize:16, fontWeight:700, color:C.text, flex:1, minWidth:0 }}>{stats.teamName}</span>
        <span style={{ fontSize:11, fontWeight:600, color:C.subtle, border:`1px solid ${C.border}`, borderRadius:6, padding:'2px 7px' }}>{isHome ? 'Playing at home' : 'Playing away'}</span>
        {team?.id && (
          <button className={`follow-btn${isTeam(team.id) ? ' on' : ''}`} aria-pressed={isTeam(team.id)} onClick={() => toggleTeam(team)}>
            <IconStar size={14} filled={isTeam(team.id)} />{isTeam(team.id) ? 'Following' : 'Follow'}
          </button>
        )}
        <Tag label="ESPN" color={C.espn} small />
      </div>

      {/* Form badges */}
      {stats.last5Results?.length > 0 && (
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>
            Last {stats.last5Results.length} games · oldest → latest
          </div>
          <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginBottom:5 }}>
            {stats.last5Results.map((r,i) => <FB key={i} r={r} />)}
          </div>
          {stats.currentStreak && (
            <span style={{ fontSize:13, color:C.subtle }}>Current run: <strong style={{ color:C.text }}>{(() => { const m = /^([WDL])(\d+)$/.exec(stats.currentStreak || ''); const v = m && {W:'won',D:'drawn',L:'lost'}[m[1]]; return m ? (m[2] === '1' ? `${v} last game` : `${v} ${m[2]} in a row`) : stats.currentStreak; })()}</strong></span>
          )}
        </div>
      )}

      {/* Last-5 results, from this team's side: opponent, home/away, result + score */}
      {stats.last5Details?.length > 0 && (
        <ol style={{ listStyle:'none', margin:'0 0 14px', padding:0, borderRadius:12, overflow:'hidden', border:`1px solid ${C.border}` }}>
          {stats.last5Details.map((d, i) => {
            const res = d.result === 'W' ? 'Won' : d.result === 'L' ? 'Lost' : 'Drew';
            const hasMine = d.myScore >= 0 && d.oppScore >= 0 && d.myScore != null && d.oppScore != null;
            const score = hasMine ? `${d.myScore}–${d.oppScore}` : (d.score || '–');
            const where = d.homeAway === 'home' ? 'Home' : 'Away';
            const comp = String(d.competition || '').replace(/^\d{4}(-\d{2,4})?\s+/, '');
            const when = d.date ? new Date(`${d.date}T12:00:00`).toLocaleDateString([], { day:'numeric', month:'short' }) : '';
            return (
              <li key={i} style={{ display:'grid', gridTemplateColumns:'26px minmax(0,1fr) auto', gap:12, alignItems:'center', padding:'10px 12px', borderTop: i ? `1px solid ${C.border}` : 'none' }}>
                <FB r={d.result} />
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:14, fontWeight:600, color:C.text, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{d.opponent}</div>
                  <div style={{ fontSize:12, color:C.muted, marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                    <span style={{ color:C.subtle }}>{where}</span>{comp && ` · ${comp}`}
                  </div>
                </div>
                <div style={{ textAlign:'right' }}>
                  <div className="num" style={{ fontSize:15, fontWeight:600, color:C.text }}>{res} {score}</div>
                  <div style={{ fontSize:12, color:C.muted, marginTop:2 }}>{when}</div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Goals per game, oldest → newest */}
      {(stats.last5GoalsScored?.length > 0 || stats.last5GoalsConceded?.length > 0) && (
        <div style={{ marginBottom:14, display:'flex', flexDirection:'column', gap:10 }}>
          {[['Goals scored', stats.last5GoalsScored, 'scored'], ['Goals conceded', stats.last5GoalsConceded, 'conceded']].map(([lbl, arr, type]) => arr?.length > 0 && (
            <div key={type} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12 }}>
              <span style={{ fontSize:13, color:C.muted }}>{lbl}</span>
              <div style={{ display:'flex', gap:4, flex:'none' }}>{arr.map((n,i) => <GP key={i} n={n} type={type}/>)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Season record */}
      {rec && (
        <div style={{ background:C.panel, borderRadius:8, padding:'12px 14px', marginBottom:14, border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:10, color:C.muted, marginBottom:8 }}>
            This season · <span style={{ color:C.subtle }}>{rec.gp} played</span>
          </div>
          <div style={{ display:'flex', gap:16, alignItems:'center' }}>
            {[{v:rec.w,l:'Won',c:C.green},{v:rec.d,l:'Drawn',c:C.yellow},{v:rec.l,l:'Lost',c:C.red}].map(({v,l,c})=>(
              <div key={l} style={{ textAlign:'center' }}>
                <div style={{ fontSize:26, fontWeight:800, color:c, lineHeight:1 }}>{v}</div>
                <div style={{ fontSize:12, color:C.muted, marginTop:4 }}>{l}</div>
              </div>
            ))}
            {stats.points != null && (
              <div style={{ marginLeft:'auto', textAlign:'right' }}>
                <div style={{ fontSize:22, fontWeight:800, color:C.teal }}>{stats.points}</div>
                <div style={{ fontSize:12, color:C.muted }}>points</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Averages */}
      {(stats.avgGoalsScored != null || stats.avgGoalsConceded != null) && (
        <div style={{ background:C.panel, borderRadius:8, padding:'10px 14px', marginBottom:14, border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:10, color:C.muted, marginBottom:8 }}>Average per game · last 5</div>
          {stats.avgGoalsScored != null && (
            <div style={{ display:'flex', justifyContent:'space-between', padding:'4px 0', borderBottom:`1px solid ${C.border}` }}>
              <span style={{ fontSize:13, color:C.muted }}>Goals scored</span>
              <span style={{ fontSize:15, fontWeight:800, color:C.teal }}>{fmt1(stats.avgGoalsScored)}</span>
            </div>
          )}
          {stats.avgGoalsConceded != null && (
            <div style={{ display:'flex', justifyContent:'space-between', padding:'4px 0' }}>
              <span style={{ fontSize:13, color:C.muted }}>Goals conceded</span>
              <span style={{ fontSize:15, fontWeight:800, color:C.text }}>{fmt1(stats.avgGoalsConceded)}</span>
            </div>
          )}
        </div>
      )}

      {/* Match stats (shots, possession etc – available for live/completed) */}
      {hasMatchStats && (
        <div style={{ background:C.panel, borderRadius:8, padding:'10px 14px', border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>This match</div>
          <SR label="Possession"     hi val={stats.possession != null ? `${stats.possession}%` : null} />
          <SR label="Shots"          hi val={stats.shots} />
          <SR label="Shots on target"hi val={stats.shotsOnTarget} />
          <SR label="Corners"           val={stats.corners} />
          <SR label="Fouls"             val={stats.fouls} />
          <SR label="Offsides"          val={stats.offsides} />
          <SR label="Yellow cards"      val={stats.yellowCards} />
          <SR label="Red cards"         val={stats.redCards} />
          <SR label="Saves"             val={stats.saves} />
          <SR label="Passes"            val={stats.passes} />
          <SR label="Pass accuracy"  hi val={stats.passAccuracy} />
          <SR label="Tackles"           val={stats.tackles} />
          <SR label="Interceptions"     val={stats.interceptions} />
          <SR label="Clearances"        val={stats.clearances} />
        </div>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  H2H
// ═════════════════════════════════════════════════════════════
function H2HPanel({ h2h, home, away }) {
  if (!h2h?.totalMeetings) return null;
  const { homeWins:hw=0, draws:dr=0, awayWins:aw=0 } = h2h;
  return (
    <div>
      <Div />
      <div style={{ fontSize:11, color:C.teal, fontWeight:700, marginBottom:10 }}>
        Head to head · {h2h.totalMeetings} meetings
      </div>
      <div style={{ display:'flex', borderRadius:8, overflow:'hidden', height:54, marginBottom:12 }}>
        {[{label:home,val:hw,bg:'#3A4248'},{label:'Draw',val:dr,bg:'#262C31'},{label:away,val:aw,bg:'#4A5560'}].map(({label,val,bg})=>(
          <div key={label} style={{ flex:Math.max(val,0.5), background:bg, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'0 4px' }}>
            <span style={{ fontSize:20, fontWeight:800, color:'#fff' }}>{val}</span>
            <span style={{ fontSize:9, color:'rgba(255,255,255,.7)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:70, textAlign:'center' }}>{label.split(' ')[0]}</span>
          </div>
        ))}
      </div>
      {h2h.recent?.length > 0 && (
        <div style={{ borderRadius:8, overflow:'hidden', border:`1px solid ${C.border}` }}>
          {h2h.recent.map((g,i)=>(
            <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr auto 1fr', gap:8, padding:'7px 12px', alignItems:'center', background:i%2===0?C.panel:'transparent', borderBottom:`1px solid ${C.border}` }}>
              <span style={{ fontSize:10, color:C.muted }}>{g.date} <span style={{ color:C.subtle }}>{g.competition}</span></span>
              <span style={{ fontSize:15, fontWeight:800, color:C.text, textAlign:'center' }}>{g.score || `${g.homeScore}–${g.awayScore}`}</span>
              <div/>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  Standings
// ═════════════════════════════════════════════════════════════
function Standings({ data, home, away }) {
  if (!data?.length) return null;
  const COLS = ['GP','W','D','L','GD','P'];
  return (
    <div>
      <Div />
      <div style={{ fontSize:11, color:C.teal, fontWeight:700, marginBottom:8 }}>League table</div>
      <div style={{ borderRadius:8, overflow:'hidden', border:`1px solid ${C.border}` }}>
        <div style={{ display:'grid', gridTemplateColumns:'18px 1fr repeat(6,26px)', gap:2, padding:'5px 10px', background:C.panel, borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:9, color:C.muted, fontWeight:700 }}>#</span>
          <span style={{ fontSize:9, color:C.muted, fontWeight:700 }}>Club</span>
          {COLS.map(c=><span key={c} style={{ fontSize:9, color:C.muted, fontWeight:700, textAlign:'center' }}>{c}</span>)}
        </div>
        {data.map((row, i) => {
          const name = row.name || '';
          const hi = [home,away].some(t => name.toLowerCase().includes(t.split(' ')[0].toLowerCase()));
          const s  = row.stats || {};
          const gp = s.GP ?? s.gamesPlayed ?? '–';
          const w  = s.W  ?? s.wins        ?? '–';
          const d  = s.D  ?? s.ties        ?? '–';
          const l  = s.L  ?? s.losses      ?? '–';
          const gd = s.GD ?? s.pointDifferential ?? '–';
          const pts = s.P ?? s.points ?? '–';
          return (
            <div key={i} style={{ display:'grid', gridTemplateColumns:'18px 1fr repeat(6,26px)', gap:2, padding:'5px 10px', background:hi?'#232A1A':i%2===0?C.panel:'transparent', borderBottom:`1px solid ${C.border}` }}>
              <span style={{ fontSize:10, color:C.muted }}>{i+1}</span>
              <span style={{ fontSize:10, color:hi?C.accent:C.text, fontWeight:hi?700:400, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{name}</span>
              {[gp,w,d,l,gd,pts].map((v,j)=>(
                <span key={j} style={{ fontSize:10, color:hi?(j===5?C.teal:C.text):C.muted, textAlign:'center', fontWeight:hi&&j===5?800:400 }}>{v}</span>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  Key Events (goals + cards)
// ═════════════════════════════════════════════════════════════
function KeyEvents({ events, homeId, awayId, home, away }) {
  if (!events?.length) return null;
  const kind = e => {
    const t = String(e.type || '').toLowerCase();
    if (e.scoring) return t.includes('own') ? 'Own goal' : t.includes('penalty') ? 'Penalty goal' : 'Goal';
    return t === 'red-card' ? 'Red card' : t === 'yellow-card' ? 'Yellow card' : null;
  };
  const mins = m => { const x = String(m || '').match(/(\d+)(?:'?\+(\d+))?/); return x ? +x[1] + (+x[2] || 0) / 100 : 999; };
  const list = events.map(e => ({ ...e, k: kind(e) })).filter(e => e.k).sort((x, y) => mins(x.minute) - mins(y.minute));
  if (!list.length) return null;

  // Running score after each goal (skipped if an own goal makes the side ambiguous)
  const ownGoal = list.some(e => e.k === 'Own goal');
  let h = 0, a = 0;
  const rows = list.map(e => {
    let score = null;
    if (e.scoring && !ownGoal) { if (String(e.teamId) === String(homeId)) h++; else if (String(e.teamId) === String(awayId)) a++; score = `${h}–${a}`; }
    return { ...e, score };
  });

  const Icon = ({ k }) => k.includes('oal')
    ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.teal} strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 5h-5L8 10z"/></svg>
    : <span aria-hidden="true" style={{ width:12, height:16, borderRadius:2, background: k === 'Red card' ? C.red : C.yellow, display:'inline-block' }} />;

  return (
    <div>
      <div style={{ fontSize:12, color:C.muted, fontWeight:600, marginBottom:6 }}>Match events</div>
      <ol style={{ listStyle:'none', margin:0, padding:0 }}>
        {rows.map((e, i) => (
          <li key={i} style={{ display:'grid', gridTemplateColumns:'40px 24px minmax(0,1fr) auto', gap:10, alignItems:'center', padding:'10px 0', borderTop: i ? `1px solid ${C.border}` : 'none' }}>
            <span className="num" style={{ fontSize:13, color:C.muted }}>{e.minute}</span>
            <span style={{ display:'flex', justifyContent:'center' }}><Icon k={e.k} /></span>
            <div style={{ minWidth:0 }}>
              <div style={{ fontSize:14, fontWeight:600, color:C.text }}>{e.k}{e.players[0] ? <span style={{ fontWeight:400, color:C.subtle }}> · {e.players[0]}</span> : null}</div>
              <div style={{ fontSize:12, color:C.muted, marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{String(e.teamId) === String(homeId) ? home : String(e.teamId) === String(awayId) ? away : ''}</div>
            </div>
            {e.score ? <span className="num" style={{ fontSize:15, fontWeight:600, color:C.text }}>{e.score}</span> : <span />}
          </li>
        ))}
      </ol>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  MatchRow — one best pick per match; tap the body for details
// ═════════════════════════════════════════════════════════════
const confColor = c => (c >= 70 ? 'var(--accent)' : 'var(--warn)');
// "in 2h 10m" / "in 35m" / "Starting soon" for upcoming kick-offs
const countdown = (m, now) => {
  if (m.isLive || m.isCompleted || !m.kickoffISO) return null;
  const mins = Math.round((new Date(m.kickoffISO) - now) / 60000);
  if (mins < -5) return null;
  if (mins <= 5) return 'Soon';
  if (mins < 60) return `in ${mins}m`;
  const h = Math.floor(mins / 60), r = mins % 60;
  if (h >= 24) return null;
  return r && h < 3 ? `in ${h}h ${r}m` : `in ${h}h`;
};

// Badge from ESPN; hidden if the image fails to load
function Crest({ src }) {
  const [ok, setOk] = useState(!!src);
  if (!ok) return <span style={{ width:18, flex:'none' }} />;
  return <img src={src} alt="" width="18" height="18" loading="lazy" onError={() => setOk(false)} style={{ width:18, height:18, objectFit:'contain', flex:'none' }} />;
}

// Picks this short add almost nothing to a ticket
const LOW_ODDS = 1.15;
// Our suggestion for a match: the model's top pick, unless its price is too
// low to help — then the most likely market that still pays at least 1.15
function smartPick(match) {
  const top = match.recs?.[0];
  if (top && top.odds >= LOW_ODDS) return { pick: top, swappedFrom: null };
  const alt = allMarkets(match).filter(mk => mk.type !== top?.type && mk.odds >= LOW_ODDS && mk.confidence >= 55)
    .sort((a, b) => b.confidence - a.confidence)[0];
  if (alt) return { pick: { ...alt, reasons: [] }, swappedFrom: top || null };
  return { pick: top || null, swappedFrom: null };
}

const timeLabel = m => {
  if (m.isLive) return (m.statusText || 'LIVE').replace(/\s*-\s*.*$/, '');
  if (m.isCompleted) return 'FT';
  if (!m.kickoffISO) return m.kickoff;
  return new Date(m.kickoffISO).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', hour12:false });
};

function OddsButton({ rec, picked, onToggle, label }) {
  return (
    <button className={`odds-btn${picked ? ' on' : ''}`} onClick={onToggle} aria-pressed={picked}
      aria-label={`${picked ? 'Remove' : 'Add'} ${label}`} title={rec.estimated ? EST_TIP : undefined}>
      <span>{odd2(rec.odds, rec.estimated)}</span>
      {picked ? <IconCheck /> : <IconPlus />}
    </button>
  );
}

function MatchCard({ match, isPicked, pickFor, onToggle, onOpenPicker, focused, onFocusHandled, now }) {
  const [open, setOpen] = useState(false);
  const cardRef = useRef(null);
  const { pick: top, swappedFrom } = smartPick(match);
  const { isMatch, toggleMatch, isTeam } = useFavs();
  const starred = isMatch(match.id);
  const star = () => toggleMatch({ id: match.id, home: match.home, away: match.away, homeLogo: match.homeTeamStats?.teamLogo, awayLogo: match.awayTeamStats?.teamLogo, kickoffISO: match.kickoffISO, league: match.league, leagueId: match.leagueId });
  const p    = match.probs || {};
  const raw  = match.rawOdds;
  const onAdd = (m, rec) => onToggle(m, rec);

  // When focused from a parlay leg: expand stats + scroll into view
  useEffect(() => {
    if (!focused) return;
    setOpen(true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    const t = setTimeout(() => onFocusHandled?.(), 1600);
    return () => clearTimeout(t);
  }, [focused]); // eslint-disable-line

  const showScore = (match.isLive || match.isCompleted) && match.homeScore != null;
  // What the row shows: the user's own pick for this match, else our suggestion
  const mine = pickFor(match.id);
  const shown = mine ? { type: mine.betType, label: mine.label, confidence: mine.confidence, odds: mine.odds, estimated: mine.estimated } : top;
  const canPick = shown && !match.isCompleted;
  const nMarkets = match.isCompleted ? 0 : allMarkets(match).length;
  const more = nMarkets > 1 && (
    <button className="more-btn" onClick={e => { e.stopPropagation(); onOpenPicker(match); }} aria-label={`See all ${nMarkets} picks for ${match.home} v ${match.away}`}>
      All {nMarkets}
    </button>
  );

  return (
    <article ref={cardRef} className={`mrow${focused ? ' focused' : ''}`}>
      <div className="mrow-main">
        <div className="num" style={{ width:46, flex:'none', textAlign:'center', fontSize:12, fontWeight:600, color: match.isLive ? 'var(--live)' : 'var(--soft-dim)' }}>
          {timeLabel(match)}
          {countdown(match, now) && <div style={{ fontSize:11, fontWeight:500, color: countdown(match, now) === 'Soon' ? 'var(--accent)' : 'var(--muted)', marginTop:3, whiteSpace:'nowrap' }}>{countdown(match, now)}</div>}
          <button className={`star-btn${starred ? ' on' : ''}`} onClick={star} aria-pressed={starred} aria-label={`${starred ? 'Unstar' : 'Star'} ${match.home} v ${match.away}`}>
            <IconStar size={17} filled={starred} />
          </button>
        </div>
        <button className="mrow-body" onClick={() => setOpen(x => !x)} aria-expanded={open}>
          <div className="team-line"><span className="team-name"><Crest src={match.homeTeamStats?.teamLogo} /><span>{match.home}</span>{isTeam(match.homeId) && <span className="fav-dot" title="You follow this team"><IconStar size={11} filled /></span>}</span>{showScore && <span className="num">{match.homeScore}</span>}</div>
          <div className="team-line"><span className="team-name"><Crest src={match.awayTeamStats?.teamLogo} /><span>{match.away}</span>{isTeam(match.awayId) && <span className="fav-dot" title="You follow this team"><IconStar size={11} filled /></span>}</span>{showScore && <span className="num">{match.awayScore}</span>}</div>
          {canPick ? (
            <div className="pick-line">
              <span style={{ color:'var(--white)', fontWeight:500, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{shown.label}</span>
              <span className="bar"><i style={{ width:`${Math.min(100, shown.confidence)}%`, background:confColor(shown.confidence) }} /></span>
              <span className="num">{shown.confidence}%</span>
              <span style={{ marginLeft:'auto', color:'var(--muted)', display:'flex' }}><IconChevron up={open} /></span>
            </div>
          ) : (
            <div className="pick-line"><span>{match.isCompleted ? 'Finished' : 'No suggested pick'}</span><span style={{ marginLeft:'auto', color:'var(--muted)', display:'flex' }}><IconChevron up={open} /></span></div>
          )}
        </button>
        {(canPick || more) && (
          <div style={{ display:'flex', flexDirection:'column', gap:6, flex:'none', alignItems:'stretch', width:64 }}>
            {canPick && <OddsButton rec={shown} picked={!!mine} onToggle={() => onToggle(match, shown)}
              label={`${shown.label}, ${match.home} v ${match.away}`} />}
            {more}
          </div>
        )}
      </div>
      {mine && top && mine.betType !== top.type && (
        <div style={{ padding:'0 12px 12px 70px', marginTop:-4, fontSize:12, color:'var(--muted)' }}>Your pick · we suggested {top.label}</div>
      )}
      {!mine && swappedFrom && !match.isCompleted && (
        <div style={{ padding:'0 12px 12px 70px', marginTop:-4, fontSize:12, lineHeight:'17px', color:'var(--muted)' }}>
          Instead of {swappedFrom.label} at {odd2(swappedFrom.odds, swappedFrom.estimated)}: odds too low to help a ticket
        </div>
      )}
      {!mine && !swappedFrom && top && top.odds < LOW_ODDS && !match.isCompleted && (
        <div style={{ padding:'0 12px 12px 70px', marginTop:-4, fontSize:12, color:'var(--warn)' }}>Low odds: adds little to a ticket</div>
      )}

      {open && canPick && top.reasons?.filter(Boolean).length > 0 && (
        <ul style={{ listStyle:'none', margin:0, padding:'0 16px 4px 70px', display:'flex', flexDirection:'column', gap:6, fontSize:13, lineHeight:'18px', color:'var(--soft-dim)' }}>
          {top.reasons.filter(Boolean).slice(0,3).map((r,i) => (
            <li key={i} style={{ display:'flex', gap:8 }}><span style={{ color:'var(--accent)', display:'flex', marginTop:2 }}><IconCheck size={13} /></span>{r}</li>
          ))}
        </ul>
      )}

      {/* Expanded */}
      {open && (
        <div style={{ padding:'8px 16px 16px', borderTop:'1px solid var(--border)', marginTop:8 }}>

          {/* Key events for completed/live */}
          {(match.isCompleted || match.isLive) && match.keyEvents?.length > 0 && (
            <KeyEvents
              events={match.keyEvents}
              homeId={match.homeId}
              awayId={match.awayId}
              home={match.home}
              away={match.away}
            />
          )}

          {/* Two-column team panels */}
          <div className="team-panels" style={{ marginTop:(match.isCompleted||match.isLive)&&match.keyEvents?.length?14:0 }}>
            <TeamPanel stats={match.homeTeamStats} role="home" team={{ id: String(match.homeId || ''), name: match.home, logo: match.homeTeamStats?.teamLogo || null, leagueId: match.leagueId }} />
            <div className="team-panels-rule" />
            <TeamPanel stats={match.awayTeamStats} role="away" team={{ id: String(match.awayId || ''), name: match.away, logo: match.awayTeamStats?.teamLogo || null, leagueId: match.leagueId }} />
          </div>

          {/* H2H */}
          <H2HPanel h2h={match.h2h} home={match.home} away={match.away} />

          {/* Probability tiles */}
          {!match.isCompleted && (() => {
            const tiles = [
              { lbl:'Home Win',  val:pct(p.homeWin), color:C.text  },
              { lbl:'Draw',      val:pct(p.draw),    color:C.yellow },
              { lbl:'Away Win',  val:pct(p.awayWin), color:C.red   },
              { lbl:'Over 2.5',  val:pct(p.over25),  color:C.teal  },
            ].filter(t => t.val);
            return tiles.length ? (
              <div>
                <Div />
                <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                  {tiles.map(({ lbl, val, color }) => (
                    <div key={lbl} style={{ flex:'1 1 70px', background:'#0a0e16', borderRadius:8, padding:'10px 12px', border:`1px solid ${C.border}` }}>
                      <div style={{ fontSize:9, color:C.muted, marginBottom:2 }}>{lbl}</div>
                      <div style={{ fontSize:18, fontWeight:800, color }}>{val}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null;
          })()}

          {/* DraftKings odds info */}
          {raw && !match.isCompleted && (
            <div style={{ marginTop:12, padding:'8px 12px', background:C.panel, borderRadius:8, border:`1px solid ${C.border}` }}>
              <div style={{ fontSize:10, color:C.muted, marginBottom:4 }}>DraftKings · O/U: {raw.overUnder ?? '–'}</div>
              <div style={{ display:'flex', gap:10, fontSize:11 }}>
                <span style={{ color:C.green }}>Home {fmt2(raw.homeWin)}</span>
                <span style={{ color:C.yellow }}>Draw {fmt2(raw.draw)}</span>
                <span style={{ color:C.red }}>Away {fmt2(raw.awayWin)}</span>
                {raw.overOdds && <span style={{ color:C.teal }}>Over {fmt2(raw.overOdds)}</span>}
              </div>
            </div>
          )}

          {/* Standings */}
          <Standings data={match.standings} home={match.home} away={match.away} />

          {/* All picks */}
          {match.recs?.length > 1 && !match.isCompleted && (
            <div>
              <Div />
              <div style={{ fontSize:11, color:C.muted, marginBottom:8 }}>All qualifying picks</div>
              {match.recs.map((rec,i) => (
                <div key={i} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 10px', marginBottom:6, background:'#0a0e16', borderRadius:8 }}>
                  <div style={{ flex:1 }}>
                    <div style={{ fontSize:12, fontWeight:600, color:C.accent, marginBottom:4 }}>{rec.label}</div>
                    <ConfBar value={rec.confidence} />
                  </div>
                  <div style={{ textAlign:'right', minWidth:44 }}>
                    <div style={{ fontSize:13, fontWeight:800, color:C.text }}>{fmt2(rec.odds)}</div>
                    <div style={{ fontSize:10, color:C.muted }}>odds</div>
                  </div>
                  <button className={`odds-btn${isPicked(match.id, rec.type) ? ' on' : ''}`} style={{ width:44, height:40 }} aria-pressed={isPicked(match.id, rec.type)} aria-label={`${isPicked(match.id, rec.type) ? 'Remove' : 'Add'} ${rec.label}`} onClick={()=>onAdd(match,rec)}>{isPicked(match.id, rec.type) ? <IconCheck /> : <IconPlus />}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </article>
  );
}

// ═════════════════════════════════════════════════════════════
//  ParlayCard — parlayLogic.js profile format (+ legacy server format)
// ═════════════════════════════════════════════════════════════
const stripEmoji = t => String(t || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();

function ParlayCard({ parlay, onUse, onFocusMatch }) {
  const isNew     = !!parlay.selections;
  const legs      = isNew ? parlay.selections : (parlay.legs || []);
  const totalOdds = isNew ? parlay.totalOdds  : parlay.combinedOdds;
  const estProb   = isNew ? parlay.estProb    : parlay.impliedProbability;
  const title     = stripEmoji(isNew ? parlay.title : `${parlay.legCount}-Leg Parlay`);
  const subtitle  = isNew ? parlay.subtitle   : (parlay.riskLevel ? `${parlay.riskLevel} risk` : '');

  return (
    <article style={{ borderRadius:18, background:'var(--bg-card)', border:'1px solid var(--border-hi)', overflow:'hidden', marginBottom:12 }}>
      <div style={{ padding:'16px 16px 10px', display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12 }}>
        <div style={{ minWidth:0 }}>
          <h3 style={{ margin:0, fontSize:17, fontWeight:600 }}>{title}</h3>
          <div style={{ fontSize:12, color:'var(--muted)', marginTop:4, lineHeight:'17px' }}>
            {subtitle}{estProb != null && <> · hit chance <span className="num" style={{ color:'var(--white)' }}>{estProb}%</span></>}
          </div>
          {isNew && parlay.estimatedLegs > 0 && (
            <div style={{ fontSize:12, color:'var(--soft-dim)', marginTop:4 }} title={EST_TIP}>≈ {parlay.estimatedLegs} leg{parlay.estimatedLegs > 1 ? 's' : ''} priced by the model. Check on SportyBet.</div>
          )}
          {isNew && !parlay.inOddsWindow && (
            <div style={{ fontSize:12, color:'var(--warn)', marginTop:4 }}>Outside the 4.0–9.0× target</div>
          )}
        </div>
        <div className="num" style={{ fontSize:30, fontWeight:600, color:'var(--accent)', letterSpacing:'-0.03em', lineHeight:'34px', flex:'none' }}>{fmt2(totalOdds)}×</div>
      </div>
      <ul style={{ listStyle:'none', margin:0, padding:'0 8px 6px' }}>
        {legs.map((s, i) => (
          <li key={i}>
            <button onClick={() => onFocusMatch?.(s.matchId)} title="See match stats"
              style={{ width:'100%', display:'flex', alignItems:'center', gap:10, padding:'10px 8px', border:0, borderTop:'1px solid var(--border)', background:'transparent', color:'inherit', textAlign:'left', cursor:'pointer', font:'inherit' }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:14, fontWeight:600 }}>{s.label}</div>
                <div style={{ fontSize:12, color:'var(--muted)', marginTop:1, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{s.home} v {s.away}</div>
              </div>
              <span className="num" style={{ fontSize:12, color:confColor(s.confidence) }}>{s.confidence}%</span>
              <span className="num" style={{ fontSize:15, fontWeight:600, minWidth:42, textAlign:'right', color:s.estimated ? 'var(--soft-dim)' : 'var(--white)' }} title={s.estimated ? EST_TIP : undefined}>{odd2(s.odds, s.estimated)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div style={{ padding:'6px 16px 16px' }}>
        <button className="btn-accent" style={{ width:'100%' }} onClick={() => onUse(parlay)}>Use this ticket</button>
      </div>
    </article>
  );
}

// ═════════════════════════════════════════════════════════════
//  BestTicket — one-tap ready-made ticket at the top of the list
// ═════════════════════════════════════════════════════════════
function BestTicket({ parlay, onUse, onMore, more }) {
  const legs = parlay.selections;
  return (
    <section aria-label="Today's best ticket" style={{ marginTop:14, borderRadius:18, background:'linear-gradient(180deg, #1D2416, #161A1D 70%)', border:'1px solid #34421A', padding:16 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12 }}>
        <div style={{ minWidth:0 }}>
          <h2 style={{ margin:0, fontSize:17, fontWeight:700, letterSpacing:'-0.01em' }}>Best ticket right now</h2>
          <div style={{ fontSize:13, color:'var(--soft-dim)', marginTop:4 }}>
            <span className="num">{legs.length}</span> picks · hit chance <span className="num" style={{ color:'var(--white)' }}>{parlay.estProb}%</span>
            {parlay.estimatedLegs > 0 && <> · ≈ some prices estimated</>}
          </div>
        </div>
        <div className="num" style={{ fontSize:30, fontWeight:600, color:'var(--accent)', letterSpacing:'-0.03em', lineHeight:'34px', flex:'none' }}>{fmt2(parlay.totalOdds)}×</div>
      </div>
      <ul style={{ listStyle:'none', margin:'12px 0 14px', padding:0, display:'flex', flexWrap:'wrap', gap:6 }}>
        {legs.map((l, i) => (
          <li key={i} style={{ fontSize:12, lineHeight:'16px', padding:'6px 9px', borderRadius:8, background:'rgba(255,255,255,0.06)', color:'var(--soft)' }}>
            <div style={{ fontSize:11, color:'var(--muted)', maxWidth:150, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{l.home} v {l.away}</div>
            {l.label} <span className="num" style={{ color:'var(--muted)' }}>{odd2(l.odds, l.estimated)}</span>
          </li>
        ))}
      </ul>
      <div style={{ display:'flex', gap:8 }}>
        <button className="btn-accent" style={{ flex:1.4 }} onClick={() => onUse(parlay)}>Use this ticket</button>
        {more > 0 && <button className="btn-ghost" style={{ flex:1 }} onClick={onMore}>{more} more</button>}
      </div>
    </section>
  );
}

// ═════════════════════════════════════════════════════════════
//  PAGE
// ═════════════════════════════════════════════════════════════
const SLIP_KEY = 'parlay-analyzer-slip';
const DAYS = [
  { off:-1, label:'Yesterday' },
  { off:0,  label:'Today' },
  { off:1,  label:'Tomorrow' },
  { off:2 }, { off:3 },
];
const dayLabel = d => d.label || (() => { const x = new Date(); x.setDate(x.getDate() + d.off); return `${x.toLocaleDateString([], { weekday:'short' })} ${x.getDate()}`; })();

function Toast({ msg }) { return msg ? <div className="toast" role="status">{msg}</div> : null; }

export default function AnalyzerPage() {
  const [startDate, setStartDate] = useState(localDate(0));
  const [endDate,   setEndDate]   = useState(localDate(0));
  const [custom,    setCustom]    = useState(false);
  const [league,    setLeague]    = useState('ALL');
  const [matches,   setMatches]   = useState([]);
  const [parlays,   setParlays]   = useState([]);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(null);
  const [tab,       setTab]       = useState('matches');
  const [bets,      setBets]      = useState(() => { try { return JSON.parse(localStorage.getItem(SLIP_KEY)) || []; } catch { return []; } });
  const [meta,      setMeta]      = useState(null);
  const [lastUpdated,    setLastUpdated]    = useState(null);
  const [refreshing,     setRefreshing]     = useState(false);
  const [focusedMatchId, setFocusedMatchId] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The search bar stays pinned. Once the day/league chips have scrolled away,
  // scrolling up (or tapping the summary button) drops them down over the list.
  // The pinned bar never changes height, so the page never jumps.
  const chipsRef = useRef(null);
  const [past, setPast] = useState(false);
  const [showDrop, setShowDrop] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const r = chipsRef.current?.getBoundingClientRect();
      const isPast = !!r && r.bottom < 70;
      setPast(isPast);
      if (!isPast) setShowDrop(false);
      else if (y > last + 8) setShowDrop(false);
      else if (y < last - 12) setShowDrop(true);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(id); }, []);
  const [toast,     setToast]     = useState(null);
  const toastT = useRef(null);

  useEffect(() => { try { localStorage.setItem(SLIP_KEY, JSON.stringify(bets)); } catch { /* private mode */ } }, [bets]);

  const notify = msg => { setToast(msg); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), 2600); };

  const focusMatch = (matchId) => { setFocusedMatchId(matchId); setTab('matches'); };

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const r    = await fetch(`/api/matches?startDate=${startDate}&endDate=${endDate}&league=${league}`);
      if (!r.ok) throw new Error(`Server ${r.status}: ${await r.text()}`);
      const data = await r.json();
      const fetchedMatches = data.matches ?? [];
      setMatches(fetchedMatches);
      setMeta(data.meta ?? null);
      setLastUpdated(new Date());
      try {
        const { generateParlays } = await import('../utils/parlayLogic.js');
        setParlays(generateParlays(fetchedMatches));
      } catch {
        setParlays(data.parlays ?? []);
      }
    } catch(e) { setError(e.message); }
    finally    { setLoading(false); }
  };

  const hardRefresh = async () => {
    setRefreshing(true);
    try { await fetch('/api/cache/clear', { method: 'POST' }); } catch { /* ignore */ }
    await load();
    setRefreshing(false);
  };

  // Analyze automatically whenever the day, range or league changes
  useEffect(() => { if (startDate && endDate && startDate <= endDate) load(); }, [startDate, endDate, league]); // eslint-disable-line

  useEffect(() => {
    if (!meta?.live || meta.live === 0) return;
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [meta?.live, startDate, endDate, league]); // eslint-disable-line

  const pickDay = off => { const d = localDate(off); setCustom(false); setStartDate(d); setEndDate(d); setShowDrop(false); };
  const activeOff = !custom && startDate === endDate ? DAYS.find(d => localDate(d.off) === startDate)?.off : undefined;

  const isPicked = (matchId, type) => bets.some(b => b.matchId === matchId && b.betType === type);
  const pickFor = matchId => bets.find(b => b.matchId === matchId);
  const [pickerMatch, setPickerMatch] = useState(null);
  const [editIdx, setEditIdx] = useState(null);   // slip leg being changed
  const legOf = (match, rec) => ({ matchId:match.id, home:match.home, away:match.away, betType:rec.type, label:rec.label, confidence:rec.confidence, odds:rec.odds, estimated:rec.estimated, date:match.date });
  const replaceLeg = (i, match, rec) => setBets(prev => prev.map((b, j) => (j === i ? legOf(match, rec) : b)));
  const editLeg = i => {
    const m = matches.find(x => x.id === bets[i]?.matchId);
    if (!m) return notify('Switch to that match’s day to change this pick.');
    setEditIdx(i); setPickerMatch(m);
  };
  const closePicker = () => { setPickerMatch(null); setEditIdx(null); };
  const togglePick = (match, rec) => setBets(prev => {
    if (prev.some(b => b.matchId === match.id && b.betType === rec.type)) return prev.filter(b => !(b.matchId === match.id && b.betType === rec.type));
    // One pick per match keeps tickets valid on SportyBet
    return [...prev.filter(b => b.matchId !== match.id), { matchId:match.id, home:match.home, away:match.away, betType:rec.type, label:rec.label, confidence:rec.confidence, odds:rec.odds, estimated:rec.estimated, date:match.date }];
  });
  const useParlay = p => {
    setBets((p.selections || p.legs || []).map(s => ({
      matchId: s.matchId, home: s.home, away: s.away, betType: s.betType || s.bettype, label: s.label,
      confidence: s.confidence, odds: s.odds, estimated: s.estimated, date: s.date,
    })));
    if (window.matchMedia('(max-width: 900px)').matches) setSheetOpen(true);
    else notify('Ticket loaded into your slip.');
  };

  // Best ready-made ticket: inside 4.0–9.0×, highest chance of landing
  const bestTicket = parlays.filter(p => p.selections?.length && p.inOddsWindow !== false)
    .sort((a, b) => (+b.estProb || 0) - (+a.estProb || 0))[0] || null;

  // Group: live first, then by league in kick-off order
  const groups = (() => {
    const live = matches.filter(m => m.isLive);
    const rest = matches.filter(m => !m.isLive);
    const out = live.length ? [{ name:'Live now', rows:live }] : [];
    const byL = new Map();
    rest.forEach(m => { const k = m.league || 'Other'; if (!byL.has(k)) byL.set(k, []); byL.get(k).push(m); });
    byL.forEach((rows, name) => out.push({ name, rows }));
    return out;
  })();

  const slipProps = { bets, onRemove: i => setBets(prev => prev.filter((_, j) => j !== i)), onClear: () => setBets([]), notify, onEdit: editLeg };
  // Other matches that could replace the leg being edited: best pick each, most likely first
  const swaps = editIdx == null ? [] : matches
    .filter(m => !m.isCompleted && !m.isLive && !bets.some(b => b.matchId === m.id))
    .map(m => ({ match: m, pick: smartPick(m).pick }))
    .filter(x => x.pick)
    .sort((a, b) => b.pick.confidence - a.pick.confidence)
    .slice(0, 8);
  const heading = activeOff === 0 ? 'Today' : activeOff !== undefined ? dayLabel(DAYS.find(d => d.off === activeOff)) : 'Selected dates';

  const filtersJSX = (
    <>
          <nav aria-label="Day" className="chips" style={{ marginTop:10 }}>
            {DAYS.map(d => (
              <button key={d.off} className={`chip${activeOff === d.off ? ' on' : ''}`} onClick={() => pickDay(d.off)} aria-pressed={activeOff === d.off}>{dayLabel(d)}</button>
            ))}
            <button className={`chip${custom ? ' on' : ''}`} onClick={() => setCustom(c => !c)} aria-expanded={custom} style={{ display:'inline-flex', alignItems:'center', gap:6 }}><IconCalendar size={15} />Range</button>
          </nav>
          {custom && (
            <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginTop:10 }}>
              {[['From', startDate, setStartDate], ['To', endDate, setEndDate]].map(([lbl, val, set]) => (
                <label key={lbl} style={{ display:'flex', flexDirection:'column', gap:4, fontSize:12, color:'var(--muted)' }}>{lbl}
                  <input type="date" className="form-input" style={{ height:40, width:170, colorScheme:'dark' }} value={val} onChange={e => set(e.target.value)} />
                </label>
              ))}
            </div>
          )}
          <nav aria-label="League" className="chips" style={{ marginTop:10 }}>
            {LEAGUES.map(l => (
              <button key={l.id} className={`chip${league === l.id ? ' accent-on' : ''}`} onClick={() => { setLeague(l.id); setShowDrop(false); }} aria-pressed={league === l.id}>{l.label}</button>
            ))}
          </nav>
    </>
  );

  return (
    <div style={{ color:'var(--white)' }}>
      <div className="analyzer-grid">
        <div style={{ minWidth:0 }}>
          <div className="tb-brandrow">
            <div className="tb-brand">
              <img src="/logo.svg" alt="" width="32" height="32" />
              <span>Parlay<span>Analyzer</span></span>
            </div>
          </div>
          <div className={`topbar${past ? ' past' : ''}`}>
            <div className="tb-searchrow">
              <div style={{ flex:1, minWidth:0 }}>
                <TeamSearch matches={matches} dayLabel={heading} onPickMatch={m => { setTab('matches'); setShowDrop(false); focusMatch(m.id); }} />
              </div>
              {past && (
                <button className="tb-summary" onClick={() => setShowDrop(v => !v)} aria-expanded={showDrop} aria-label="Day and league filters">
                  <span>{heading}{league !== 'ALL' ? ` · ${LEAGUES.find(l => l.id === league)?.label}` : ''}</span><IconChevron up={showDrop} />
                </button>
              )}
            </div>
            {past && (
              <div className={`tb-drop${showDrop ? ' open' : ''}`} aria-hidden={!showDrop}>
                {filtersJSX}
              </div>
            )}
          </div>
          <div ref={chipsRef} className="tb-chips">
            {filtersJSX}
          </div>

          <header style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', gap:12, marginTop:16 }}>
            <div style={{ minWidth:0 }}>
              <h1 style={{ margin:0, fontSize:26, fontWeight:700, letterSpacing:'-0.02em' }}>{heading}</h1>
              <div style={{ fontSize:13, color:'var(--muted)', marginTop:4, display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                {meta && <span className="num">{meta.total} fixtures</span>}
                {meta?.live > 0 && <span style={{ display:'inline-flex', alignItems:'center', gap:6, color:'var(--soft-dim)' }}><span style={{ width:7, height:7, borderRadius:'50%', background:'var(--live)', animation:'pulse 1.4s infinite' }} />{meta.live} live</span>}
                {lastUpdated && <span>Updated {lastUpdated.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}</span>}
              </div>
            </div>
            <button className="icon-btn" onClick={hardRefresh} disabled={loading || refreshing} aria-label="Fetch fresh data from ESPN" title="Fetch fresh data from ESPN">
              <span style={{ display:'flex', animation: refreshing ? 'spin 0.8s linear infinite' : 'none' }}><IconRefresh /></span>
            </button>
          </header>

          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', margin:'18px 0 4px' }}>
            <div className="seg" role="tablist" aria-label="View">
              <button role="tab" aria-selected={tab === 'matches'} onClick={() => setTab('matches')}>Matches <span className="num" style={{ color:'var(--muted)' }}>{matches.length}</span></button>
              <button role="tab" aria-selected={tab === 'parlays'} onClick={() => setTab('parlays')}>Suggested <span className="num" style={{ color:'var(--muted)' }}>{parlays.length}</span></button>
            </div>
          </div>

          {error && (
            <div role="alert" style={{ margin:'12px 0', padding:'12px 14px', borderRadius:12, background:'#2A1517', border:'1px solid #5C2A2D', color:'#FFB4AD', fontSize:13, display:'flex', gap:10, alignItems:'center' }}>
              <IconAlert /><span style={{ flex:1 }}>Couldn't load matches. {error}</span>
              <button className="btn-ghost" style={{ height:36, fontSize:13 }} onClick={load}>Try again</button>
            </div>
          )}

          {loading && (
            <div aria-busy="true" aria-label="Loading matches" style={{ marginTop:14 }}>
              {[0,1,2,3,4].map(i => <div key={i} className="skeleton" style={{ height:86, marginBottom:6 }} />)}
            </div>
          )}

          {!loading && tab === 'matches' && matches.length === 0 && !error && (
            <div style={{ padding:'48px 16px', textAlign:'center' }}>
              <div style={{ fontSize:16, fontWeight:600 }}>No fixtures for this day</div>
              <p style={{ fontSize:13, color:'var(--muted)', marginTop:6 }}>Try another day, or switch to All leagues.</p>
              <button className="btn-ghost" style={{ marginTop:14, height:42 }} onClick={() => pickDay(1)}>Show tomorrow</button>
            </div>
          )}

          {!loading && tab === 'matches' && bestTicket && (
            <BestTicket parlay={bestTicket} onUse={useParlay} onMore={() => setTab('parlays')} more={parlays.length - 1} />
          )}

          {!loading && tab === 'matches' && groups.map(g => (
            <section key={g.name}>
              <h2 className="group-h"><span>{g.name}</span><span className="num">{g.rows.length}</span></h2>
              {g.rows.map(m => (
                <MatchCard key={m.id} match={m} now={now} isPicked={isPicked} pickFor={pickFor} onToggle={togglePick} onOpenPicker={setPickerMatch}
                  focused={m.id === focusedMatchId} onFocusHandled={() => setFocusedMatchId(null)} />
              ))}
            </section>
          ))}

          {!loading && tab === 'parlays' && (
            <div style={{ marginTop:12 }}>
              {parlays.length === 0 ? (
                <div style={{ padding:'48px 16px', textAlign:'center' }}>
                  <div style={{ fontSize:16, fontWeight:600 }}>No suggested tickets yet</div>
                  <p style={{ fontSize:13, color:'var(--muted)', marginTop:6 }}>Tickets are built from upcoming matches. Pick a day that still has fixtures to play.</p>
                </div>
              ) : (
                <>
                  <p style={{ fontSize:13, color:'var(--muted)', margin:'0 4px 12px', lineHeight:'19px' }}>Built from {heading.toLowerCase() === 'today' ? "today's" : 'these'} fixtures. Every ticket aims for 4.0–9.0× combined odds. Tap a leg to see its match stats.</p>
                  {parlays.map(p => <ParlayCard key={p.id} parlay={p} onUse={useParlay} onFocusMatch={focusMatch} />)}
                </>
              )}
            </div>
          )}
        </div>

        <SlipPanel {...slipProps} />
      </div>
      <SlipSheet open={sheetOpen} setOpen={setSheetOpen} {...slipProps} />
      {pickerMatch && <MarketPicker match={pickerMatch} isPicked={isPicked}
        editing={editIdx != null} swaps={swaps}
        onSwap={(m, pick) => { replaceLeg(editIdx, m, pick); closePicker(); notify(`Swapped in ${m.home} v ${m.away}: ${pick.label}`); }}
        onToggle={(m, mk) => {
          if (editIdx != null) {
            if (!isPicked(m.id, mk.type)) { replaceLeg(editIdx, m, mk); notify(`Changed to ${mk.label}`); }
            return closePicker();
          }
          const adding = !isPicked(m.id, mk.type); togglePick(m, mk);
          if (adding) { closePicker(); notify(`Added ${mk.label}`); }
        }}
        onClose={closePicker} />}
      <Toast msg={toast} />
    </div>
  );
}
