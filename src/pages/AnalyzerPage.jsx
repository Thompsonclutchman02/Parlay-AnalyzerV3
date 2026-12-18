import { useState, useEffect, useRef } from 'react';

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
const today = () => new Date().toISOString().slice(0, 10);

const LEAGUES = [
  { id:'ALL',   label:'All Leagues' },
  { id:'PL',    label:'🏴󠁧󠁢󠁥󠁮󠁧󠁿 Premier League' },
  { id:'UCL',   label:'🇪🇺 Champions League' },
  { id:'UEL',   label:'🇪🇺 Europa League' },
  { id:'CONF',  label:'🇪🇺 Conference League' },
  { id:'LL',    label:'🇪🇸 La Liga' },
  { id:'BL',    label:'🇩🇪 Bundesliga' },
  { id:'L1',    label:'🇫🇷 Ligue 1' },
  { id:'SA',    label:'🇮🇹 Serie A' },
  { id:'EL',    label:'🇳🇱 Eredivisie' },
  { id:'POR',   label:'🇵🇹 Primeira Liga' },
  { id:'CHAMP', label:'🏴󠁧󠁢󠁥󠁮󠁧󠁿 Championship' },
  { id:'SPL',   label:'🏴󠁧󠁢󠁳󠁣󠁴󠁿 Scottish Prem' },
  { id:'BEL',   label:'🇧🇪 Belgian Pro League' },
  { id:'TUR',   label:'🇹🇷 Süper Lig' },
];

const C = {
  bg:'#0d1117', card:'#161b22', border:'#21262d', panel:'#0d1117',
  muted:'#6b7280', subtle:'#9ca3af', text:'#f0f6fc',
  blue:'#1c5d99', teal:'#39a0cc', green:'#22c55e',
  yellow:'#eab308', red:'#ef4444', accent:'#bbcde5', espn:'#cc0c0c',
};
const card = (x={}) => ({ background:C.card, border:`1px solid ${C.border}`, borderRadius:10, ...x });

// ── Small atoms ───────────────────────────────────────────────
function FB({ r }) {
  const bg = r==='W'?C.green:r==='D'?C.yellow:r==='L'?C.red:C.muted;
  return <span style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:26, height:26, borderRadius:5, background:bg, color:'#fff', fontSize:12, fontWeight:800, flexShrink:0 }}>{r}</span>;
}

function GP({ n, type }) {
  const s = type==='scored';
  const bg    = s?(n>=2?'#14532d':n===1?'#1a3a20':'#1e2330'):(n>=2?'#4c1d1d':n===1?'#3b1515':'#1e2330');
  const color = s?(n>=2?C.green:n===1?'#86efac':C.muted):(n>=2?C.red:n===1?'#fca5a5':C.muted);
  return <span style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:22, height:22, borderRadius:4, background:bg, color, fontSize:12, fontWeight:800, border:`1px solid ${color}44` }}>{n}</span>;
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
      <span style={{ fontSize:11, color:C.muted }}>{label}</span>
      {children
        ? <div style={{ display:'flex', gap:3 }}>{children}</div>
        : <span style={{ fontSize:12, fontWeight:700, color:hi?C.teal:C.text }}>{val}</span>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  TeamPanel  — uses homeTeamStats / awayTeamStats from server
// ═════════════════════════════════════════════════════════════
function TeamPanel({ stats, role }) {
  if (!stats) return (
    <div style={{ flex:1, textAlign:'center', padding:'20px 0' }}>
      <span style={{ fontSize:11, color:C.muted, fontStyle:'italic' }}>No ESPN data</span>
    </div>
  );

  const isHome = role==='home';
  const icon   = isHome ? '🏠' : '✈️';
  const rec    = stats.seasonRecord;
  const hasMatchStats = stats.shots != null || stats.possession != null;

  return (
    <div style={{ flex:1, minWidth:0 }}>

      {/* Team header */}
      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:12 }}>
        <span style={{ fontSize:13 }}>{icon}</span>
        <span style={{ fontSize:14, fontWeight:800, color:C.text, flex:1 }}>{stats.teamName}</span>
        <Tag label="ESPN" color={C.espn} small />
      </div>

      {/* Form badges */}
      {stats.last5Results?.length > 0 && (
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase', letterSpacing:1, marginBottom:6 }}>
            Last {stats.last5Results.length} Games
          </div>
          <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginBottom:5 }}>
            {stats.last5Results.map((r,i) => <FB key={i} r={r} />)}
          </div>
          {stats.currentStreak && (
            <span style={{ fontSize:11, color:C.subtle }}>Streak: <strong style={{ color:C.text }}>{stats.currentStreak}</strong></span>
          )}
        </div>
      )}

      {/* Last-5 match details (ESPN Statistics page layout) */}
      {stats.last5Details?.length > 0 && (
        <div style={{ marginBottom:14, borderRadius:8, overflow:'hidden', border:`1px solid ${C.border}` }}>
          {stats.last5Details.map((d, i) => (
            <div key={i} style={{ display:'grid', gridTemplateColumns:'26px 1fr auto', gap:6, alignItems:'center', padding:'6px 10px', background:i%2===0?C.panel:'transparent', borderBottom:i<stats.last5Details.length-1?`1px solid ${C.border}`:'none' }}>
              <FB r={d.result} />
              <div>
                <div style={{ fontSize:11, fontWeight:600, color:C.text }}>
                  {d.homeAway==='home'?'vs':'@'} {d.opponent}
                </div>
                {d.competition && <div style={{ fontSize:9, color:C.muted, marginTop:1 }}>{d.competition}</div>}
              </div>
              <div style={{ textAlign:'right' }}>
                <div style={{ fontSize:13, fontWeight:800, color:C.text }}>{d.score || (d.myScore >= 0 && d.oppScore >= 0 ? `${d.myScore}–${d.oppScore}` : '–')}</div>
                <div style={{ fontSize:9, color:C.muted }}>{d.date?.slice(5)?.replace('-','/')}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Goal pills */}
      {(stats.last5GoalsScored?.length > 0 || stats.last5GoalsConceded?.length > 0) && (
        <div style={{ marginBottom:14 }}>
          {stats.last5GoalsScored?.length > 0 && (
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:5 }}>
              <span style={{ fontSize:10, color:C.muted, minWidth:85 }}>Goals scored</span>
              <div style={{ display:'flex', gap:3 }}>{stats.last5GoalsScored.map((n,i) => <GP key={i} n={n} type="scored"/>)}</div>
            </div>
          )}
          {stats.last5GoalsConceded?.length > 0 && (
            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
              <span style={{ fontSize:10, color:C.muted, minWidth:85 }}>Goals conceded</span>
              <div style={{ display:'flex', gap:3 }}>{stats.last5GoalsConceded.map((n,i) => <GP key={i} n={n} type="conceded"/>)}</div>
            </div>
          )}
        </div>
      )}

      {/* Season record */}
      {rec && (
        <div style={{ background:C.panel, borderRadius:8, padding:'12px 14px', marginBottom:14, border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase', letterSpacing:1, marginBottom:8 }}>
            Season Record <span style={{ color:C.subtle }}>{rec.gp} GP</span>
          </div>
          <div style={{ display:'flex', gap:16, alignItems:'center' }}>
            {[{v:rec.w,l:'W',c:C.green},{v:rec.d,l:'D',c:C.yellow},{v:rec.l,l:'L',c:C.red}].map(({v,l,c})=>(
              <div key={l} style={{ textAlign:'center' }}>
                <div style={{ fontSize:26, fontWeight:800, color:c, lineHeight:1 }}>{v}</div>
                <div style={{ fontSize:9, color:C.muted, marginTop:3 }}>{l}</div>
              </div>
            ))}
            {stats.points != null && (
              <div style={{ marginLeft:'auto', textAlign:'right' }}>
                <div style={{ fontSize:22, fontWeight:800, color:C.teal }}>{stats.points}</div>
                <div style={{ fontSize:9, color:C.muted }}>pts</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Averages */}
      {(stats.avgGoalsScored != null || stats.avgGoalsConceded != null) && (
        <div style={{ background:C.panel, borderRadius:8, padding:'10px 14px', marginBottom:14, border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase', letterSpacing:1, marginBottom:8 }}>Avg / Game (last 5)</div>
          {stats.avgGoalsScored != null && (
            <div style={{ display:'flex', justifyContent:'space-between', padding:'4px 0', borderBottom:`1px solid ${C.border}` }}>
              <span style={{ fontSize:11, color:C.muted }}>Goals scored</span>
              <span style={{ fontSize:15, fontWeight:800, color:C.teal }}>{fmt1(stats.avgGoalsScored)}</span>
            </div>
          )}
          {stats.avgGoalsConceded != null && (
            <div style={{ display:'flex', justifyContent:'space-between', padding:'4px 0' }}>
              <span style={{ fontSize:11, color:C.muted }}>Goals conceded</span>
              <span style={{ fontSize:15, fontWeight:800, color:C.text }}>{fmt1(stats.avgGoalsConceded)}</span>
            </div>
          )}
        </div>
      )}

      {/* Match stats (shots, possession etc – available for live/completed) */}
      {hasMatchStats && (
        <div style={{ background:C.panel, borderRadius:8, padding:'10px 14px', border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase', letterSpacing:1, marginBottom:6 }}>Match Stats</div>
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
      <div style={{ fontSize:11, color:C.teal, fontWeight:700, textTransform:'uppercase', letterSpacing:1, marginBottom:10 }}>
        ⚔️ Head to Head — {h2h.totalMeetings} meetings
      </div>
      <div style={{ display:'flex', borderRadius:8, overflow:'hidden', height:54, marginBottom:12 }}>
        {[{label:home,val:hw,bg:C.blue},{label:'Draw',val:dr,bg:'#374151'},{label:away,val:aw,bg:'#1e3a5f'}].map(({label,val,bg})=>(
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
      <div style={{ fontSize:11, color:C.teal, fontWeight:700, textTransform:'uppercase', letterSpacing:1, marginBottom:8 }}>📊 League Table</div>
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
            <div key={i} style={{ display:'grid', gridTemplateColumns:'18px 1fr repeat(6,26px)', gap:2, padding:'5px 10px', background:hi?'#1c2a3a':i%2===0?C.panel:'transparent', borderBottom:`1px solid ${C.border}` }}>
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
  const goals = events.filter(e => e.scoring);
  const cards = events.filter(e => !e.scoring && (e.type === 'yellow-card' || e.type === 'red-card'));
  if (!goals.length && !cards.length) return null;

  return (
    <div>
      <Div />
      <div style={{ fontSize:11, color:C.teal, fontWeight:700, textTransform:'uppercase', letterSpacing:1, marginBottom:8 }}>⚽ Match Events</div>
      {goals.map((e,i) => (
        <div key={i} style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 0', borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:11, color:C.muted, width:32 }}>{e.minute}</span>
          <span style={{ fontSize:13 }}>⚽</span>
          <span style={{ fontSize:11, color:C.text, flex:1 }}>{e.players[0] || ''}</span>
          <span style={{ fontSize:10, color:C.muted }}>{String(e.teamId)===String(homeId)?home:away}</span>
        </div>
      ))}
      {cards.map((e,i) => (
        <div key={i} style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 0', borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:11, color:C.muted, width:32 }}>{e.minute}</span>
          <span style={{ fontSize:13 }}>{e.type==='red-card'?'🟥':'🟨'}</span>
          <span style={{ fontSize:11, color:C.text, flex:1 }}>{e.players[0] || ''}</span>
          <span style={{ fontSize:10, color:C.muted }}>{String(e.teamId)===String(homeId)?home:away}</span>
        </div>
      ))}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  MatchCard
// ═════════════════════════════════════════════════════════════
function MatchCard({ match, onAdd, focused, onFocusHandled }) {
  const [open, setOpen] = useState(false);
  const cardRef = useRef(null);
  const top  = match.recs?.[0];
  const p    = match.probs || {};
  const o    = match.odds  || {};
  const raw  = match.rawOdds;

  // When this card is focused from the parlay tab: expand stats + scroll into view
  useEffect(() => {
    if (!focused) return;
    setOpen(true);
    // Double rAF ensures we wait for the expand re-render before scrolling
    requestAnimationFrame(() => requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    onFocusHandled?.(); // clear focus so it doesn't re-trigger on re-renders
  }, [focused]); // eslint-disable-line

  const est  = match.oddsEstimated || {};
  const oddsGrid = [
    { lbl:'1 (Home)', val:o.homeWin, prob:p.homeWin, est:est.homeWin },
    { lbl:'X (Draw)', val:o.draw,    prob:p.draw,    est:est.draw    },
    { lbl:'2 (Away)', val:o.awayWin, prob:p.awayWin, est:est.awayWin },
    { lbl:'DC 1X',    val:o.dcHome,  prob:p.dcHome,  est:est.dcHome  },
    { lbl:'DC X2',    val:o.dcAway,  prob:p.dcAway,  est:est.dcAway  },
    { lbl:'O1.5',     val:o.over15,  prob:p.over15,  est:est.over15  },
    { lbl:'O2.5',     val:o.over25,  prob:p.over25,  est:est.over25  },
  ].filter(x => x.val);

  const statusBadge = match.isLive
    ? <Tag label="🔴 LIVE" color={C.red} small />
    : match.isCompleted
    ? <Tag label="FT" color={C.muted} small />
    : null;

  return (
    <div
      ref={cardRef}
      style={{
        ...card({ marginBottom:12, overflow:'hidden' }),
        // Teal ring briefly highlights the card when jumped to from a parlay leg
        outline: focused ? `2px solid ${C.teal}` : '2px solid transparent',
        transition: 'outline-color .4s',
      }}
    >

      {/* Header */}
      <div style={{ padding:'12px 16px', background:'#0a0e16', borderBottom:`1px solid ${C.border}` }}>
        <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <span style={{ fontSize:12, color:C.teal, fontWeight:600 }}>{match.leagueFlag} {match.league}</span>
            {match.espnOk && <Tag label="ESPN" color={C.espn} small />}
            {statusBadge}
          </div>
          <span style={{ fontSize:11, color:C.muted }}>{kickoffLocal(match)}</span>
        </div>

        {/* Score for live/finished, teams for upcoming */}
        {(match.isLive || match.isCompleted) && match.homeScore != null ? (
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:3 }}>
            <span style={{ fontSize:15, fontWeight:700, color:C.text, flex:1 }}>{match.home}</span>
            <div style={{ background:'#1a1f2e', borderRadius:8, padding:'6px 16px', display:'flex', gap:10, alignItems:'center' }}>
              <span style={{ fontSize:26, fontWeight:800, color:C.text }}>{match.homeScore}</span>
              <span style={{ fontSize:16, color:C.muted }}>–</span>
              <span style={{ fontSize:26, fontWeight:800, color:C.text }}>{match.awayScore}</span>
            </div>
            <span style={{ fontSize:15, fontWeight:700, color:C.text, flex:1, textAlign:'right' }}>{match.away}</span>
          </div>
        ) : (
          <div style={{ fontSize:18, fontWeight:800, color:C.text, marginBottom:3 }}>
            {match.home} <span style={{ color:C.muted, fontWeight:400, fontSize:14 }}>vs</span> {match.away}
          </div>
        )}

        {match.venue && <div style={{ fontSize:10, color:C.muted }}>📍 {match.venue}</div>}
        <div style={{ fontSize:10, color:C.muted, marginTop:2 }}>{match.source}</div>
      </div>

      {/* Top pick */}
      {top && !match.isCompleted && (
        <div style={{ padding:'10px 16px', borderBottom:`1px solid ${C.border}` }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:7 }}>
            <span style={{ fontSize:13, fontWeight:700, color:C.accent }}>🎯 {top.label}</span>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              <span style={{ fontSize:12, color:C.teal }} title={top.estimated ? EST_TIP : undefined}>Odds: <strong style={{ color:C.text }}>{odd2(top.odds, top.estimated)}</strong></span>
              <button onClick={()=>onAdd(match,top)} style={{ fontSize:11, padding:'4px 10px', borderRadius:6, border:'none', background:C.blue, color:'#fff', cursor:'pointer', fontWeight:600 }}>+ Add</button>
            </div>
          </div>
          <ConfBar value={top.confidence} />
          {top.reasons?.filter(Boolean).slice(0,2).map((r,i)=>(
            <div key={i} style={{ fontSize:11, color:C.subtle, display:'flex', gap:6, marginTop:5 }}>
              <span>💡</span><span>{r}</span>
            </div>
          ))}
        </div>
      )}

      {/* Odds grid */}
      {oddsGrid.length > 0 && !match.isCompleted && (
        <div style={{ display:'flex', padding:'10px 16px', gap:6, flexWrap:'wrap', borderBottom:`1px solid ${C.border}` }}>
          {oddsGrid.map(({ lbl, val, prob, est }) => (
            <div key={lbl} title={est ? EST_TIP : undefined} style={{ flex:'1 1 60px', background:'#0a0e16', borderRadius:8, padding:'8px 6px', textAlign:'center', minWidth:60 }}>
              <div style={{ fontSize:9, color:C.muted }}>{lbl}</div>
              <div style={{ fontSize:15, fontWeight:800, color:est ? C.subtle : C.text }}>{odd2(val, est)}</div>
              {pct(prob) && <div style={{ fontSize:9, color:C.teal }}>{pct(prob)}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Expand */}
      <button onClick={()=>setOpen(x=>!x)} style={{ width:'100%', padding:'9px 16px', background:'transparent', border:'none', cursor:'pointer', color:C.teal, fontSize:12, fontWeight:600 }}>
        {open ? '▲ Hide details' : '▼ Show ESPN stats · form · H2H · standings'}
      </button>

      {/* Expanded */}
      {open && (
        <div style={{ padding:'16px' }}>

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
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1px 1fr', gap:16, marginTop:(match.isCompleted||match.isLive)&&match.keyEvents?.length?14:0 }}>
            <TeamPanel stats={match.homeTeamStats} role="home" />
            <div style={{ background:C.border }} />
            <TeamPanel stats={match.awayTeamStats} role="away" />
          </div>

          {/* H2H */}
          <H2HPanel h2h={match.h2h} home={match.home} away={match.away} />

          {/* Probability tiles */}
          {!match.isCompleted && (() => {
            const tiles = [
              { lbl:'Home Win',  val:pct(p.homeWin), color:C.blue  },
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
                  <button onClick={()=>onAdd(match,rec)} style={{ fontSize:11, padding:'4px 8px', borderRadius:6, border:`1px solid ${C.border}`, background:'transparent', color:C.subtle, cursor:'pointer' }}>+</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  ParlayCard — handles both parlayLogic.js profile format
//  (title/subtitle/color/selections/totalOdds) and legacy server
//  format (legCount/riskLevel/combinedOdds/legs)
// ═════════════════════════════════════════════════════════════
function ParlayCard({ parlay, onUse, onFocusMatch }) {
  // Normalise: support both new parlayLogic format and legacy server format
  const isNew     = !!parlay.selections;
  const legs      = isNew ? parlay.selections : (parlay.legs || []);
  const totalOdds = isNew ? parlay.totalOdds  : parlay.combinedOdds;
  const estProb   = isNew ? parlay.estProb    : parlay.impliedProbability;
  const legCount  = isNew ? parlay.legCount   : parlay.legCount;
  const color     = isNew ? parlay.color      : ({Low:C.green,Medium:C.yellow,High:C.red}[parlay.riskLevel] || C.teal);
  const title     = isNew ? parlay.title      : `${legCount}-Leg Parlay`;
  const subtitle  = isNew ? parlay.subtitle   : (parlay.riskLevel ? `${parlay.riskLevel} risk` : '');

  return (
    <div style={{ ...card({ marginBottom:10, overflow:'hidden' }) }}>

      {/* Profile header band */}
      <div style={{ background:`${color}18`, borderBottom:`2px solid ${color}`, padding:'12px 14px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
          <div>
            <div style={{ fontSize:14, fontWeight:800, color:C.text }}>{title}</div>
            {subtitle && <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>{subtitle}</div>}
          </div>
          <div style={{ textAlign:'right' }}>
            <div style={{ fontSize:24, fontWeight:800, color }}>{fmt2(totalOdds)}x</div>
            <div style={{ fontSize:10, color:C.muted }}>{estProb}% implied · {legCount} legs</div>
            {isNew && !parlay.inOddsWindow && (
              <div style={{ fontSize:9, color:C.yellow, marginTop:2 }}>⚠ outside 4–9x target</div>
            )}
            {isNew && parlay.estimatedLegs > 0 && (
              <div style={{ fontSize:9, color:C.subtle, marginTop:2 }} title={EST_TIP}>
                ≈ {parlay.estimatedLegs} leg{parlay.estimatedLegs > 1 ? 's' : ''} priced by model
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Selections / legs — each row is clickable to jump to match stats */}
      <div style={{ padding:'10px 14px' }}>
        {legs.map((s, i) => (
          <div
            key={i}
            onClick={() => onFocusMatch?.(s.matchId)}
            title="Click to view match statistics"
            style={{
              display:'flex', justifyContent:'space-between', alignItems:'center',
              padding:'7px 10px', marginBottom:4, background:'#0a0e16', borderRadius:6,
              cursor: onFocusMatch ? 'pointer' : 'default',
            }}
            onMouseEnter={e => { if (onFocusMatch) e.currentTarget.style.background = '#111827'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#0a0e16'; }}
          >
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:10, color:C.muted, marginBottom:1 }}>
                {s.leagueFlag} {s.home} vs {s.away}
              </div>
              <div style={{ fontSize:12, fontWeight:700, color:C.accent }}>{s.label}</div>
              {isNew && s.reason && (
                <div style={{ fontSize:9, color:C.muted, marginTop:1,
                              overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:200 }}>
                  {s.reason}
                </div>
              )}
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:8, flexShrink:0, marginLeft:10 }}>
              <div style={{ textAlign:'right' }}>
                <div style={{ fontSize:13, fontWeight:800, color:s.estimated ? C.subtle : C.text }}
                     title={s.estimated ? EST_TIP : undefined}>{odd2(s.odds, s.estimated)}</div>
                <div style={{ fontSize:10, color:C.green }}>{s.confidence}%</div>
              </div>
              {/* Stats shortcut indicator */}
              {onFocusMatch && (
                <span style={{ fontSize:14, color:C.muted, opacity:.6 }}>📊</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div style={{ padding:'0 14px 14px' }}>
        <button onClick={() => onUse(parlay)}
          style={{ width:'100%', padding:'11px 0', background:color, color:'#fff',
                   border:'none', borderRadius:8, cursor:'pointer', fontSize:13, fontWeight:800 }}>
          Use This Parlay → Place on SportyBet
        </button>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  SportybetModal  — bet reference card + direct link to SportyBet
// ═════════════════════════════════════════════════════════════
//  Market names mapped to SportyBet's labels so the user knows
//  exactly which market to select on the site.
const SPORTYBET_MARKETS = {
  home_win: '1X2 → Home',
  away_win: '1X2 → Away',
  dc_home:  'Double Chance → 1X',
  dc_away:  'Double Chance → X2',
  over15:   'Over/Under → Over 1.5',
  over25:   'Over/Under → Over 2.5',
  btts:     'Both Teams to Score → Yes',
};

function SportybetModal({ parlay, onClose }) {
  const [copied, setCopied] = useState(false);

  const textRef = parlay.selections.map((s, i) =>
    `Leg ${i + 1}: ${s.home} vs ${s.away}\n` +
    `  Pick:   ${s.label}\n` +
    `  Market: ${SPORTYBET_MARKETS[s.betType] || s.betType}\n` +
    `  Odds:   @${(+s.odds).toFixed(2)}${s.estimated ? ' (estimate, check price)' : ''}`
  ).join('\n\n') +
  `\n\n${'─'.repeat(32)}\n` +
  `Combined Odds: ${(+parlay.totalOdds).toFixed(2)}x\n` +
  `Est. Probability: ${parlay.estProb}%`;

  const copy = () => {
    navigator.clipboard?.writeText(textRef).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const openSportybet = () => {
    window.open('https://www.sportybet.com/zm/sport/football', '_blank', 'noopener');
  };

  return (
    <div
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.75)', zIndex:2000,
               display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
    >
      <div style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:14,
                    width:'100%', maxWidth:460, maxHeight:'90vh', overflowY:'auto' }}>

        {/* Header */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center',
                      padding:'14px 18px', borderBottom:`1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize:15, fontWeight:800, color:C.text }}>🎯 Bet Reference</div>
            <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>
              Keep this open while placing on SportyBet
            </div>
          </div>
          <button onClick={onClose}
            style={{ background:'none', border:`1px solid ${C.border}`, borderRadius:6,
                     color:C.muted, cursor:'pointer', fontSize:18, width:30, height:30,
                     display:'flex', alignItems:'center', justifyContent:'center' }}>
            ×
          </button>
        </div>

        {/* Selections */}
        <div style={{ padding:'14px 18px' }}>
          {parlay.selections.map((s, i) => (
            <div key={i} style={{ padding:'10px 12px', marginBottom:8,
                                  background:'#0a0e16', borderRadius:8,
                                  border:`1px solid ${C.border}` }}>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                <span style={{ fontSize:10, color:C.muted }}>
                  Leg {i + 1} &nbsp;·&nbsp; {s.leagueFlag}
                </span>
                <span style={{ fontSize:13, fontWeight:800, color:C.teal }} title={s.estimated ? EST_TIP : undefined}>
                  @{odd2(s.odds, s.estimated)}
                </span>
              </div>
              <div style={{ fontSize:13, fontWeight:700, color:C.text, marginBottom:4 }}>
                {s.home} vs {s.away}
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <span style={{ fontSize:12, color:C.accent }}>{s.label}</span>
                <span style={{ fontSize:10, padding:'2px 6px', borderRadius:4,
                               background:C.border, color:C.muted, whiteSpace:'nowrap' }}>
                  {SPORTYBET_MARKETS[s.betType] || s.betType}
                </span>
              </div>
            </div>
          ))}

          {/* Combined odds summary */}
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center',
                        padding:'12px 14px', borderRadius:8,
                        background:'#0d1117', border:`2px solid ${C.teal}55`, marginTop:4 }}>
            <div>
              <div style={{ fontSize:11, color:C.muted }}>Combined Odds</div>
              <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>
                Est. Probability
              </div>
            </div>
            <div style={{ textAlign:'right' }}>
              <div style={{ fontSize:26, fontWeight:800, color:C.teal, lineHeight:1 }}>
                {(+parlay.totalOdds).toFixed(2)}x
              </div>
              <div style={{ fontSize:12, color:C.muted, marginTop:2 }}>
                {parlay.estProb}%
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div style={{ padding:'0 18px 18px', display:'flex', gap:10 }}>
          <button onClick={copy}
            style={{ flex:1, padding:'11px 0', borderRadius:8, cursor:'pointer',
                     background: copied ? C.green : 'transparent',
                     border:`1px solid ${copied ? C.green : C.border}`,
                     color: copied ? '#fff' : C.subtle, fontSize:12, fontWeight:600,
                     transition:'all .2s' }}>
            {copied ? '✅ Copied!' : '📋 Copy as text'}
          </button>
          <button onClick={openSportybet}
            style={{ flex:1.4, padding:'11px 0', borderRadius:8, cursor:'pointer',
                     background:'#00873d', border:'none',
                     color:'#fff', fontSize:13, fontWeight:800 }}>
            Open SportyBet →
          </button>
        </div>

        <div style={{ padding:'0 18px 14px', fontSize:10, color:C.muted, textAlign:'center' }}>
          Search each team name in SportyBet's search bar to find the match
          {parlay.estimatedLegs > 0 && <><br/>≈ prices are model estimates. The combined odds on SportyBet will differ.</>}
        </div>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  BetBuilder  — with ZMW stake calculator
// ═════════════════════════════════════════════════════════════
function BetBuilder({ bets, onRemove, onClear }) {
  const [stake, setStake] = useState('');
  const combined  = bets.reduce((a, b) => a * (b.odds || 1), 1);
  const stakeNum  = parseFloat(stake) || 0;
  const potential = stakeNum > 0 ? (stakeNum * combined) : null;
  const profit    = potential ? (potential - stakeNum) : null;

  return (
    <div className="bet-builder" style={{ ...card({ padding:16 }) }}>
      <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:12 }}>🎰 Parlay Builder</div>

      {bets.length === 0 ? (
        <div style={{ fontSize:12, color:C.muted, textAlign:'center', padding:'24px 0' }}>
          Click <strong style={{ color:C.teal }}>+ Add</strong> on any match
        </div>
      ) : (
        <>
          {bets.map((b, i) => (
            <div key={i} style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 10px',
                                  marginBottom:6, background:'#0a0e16', borderRadius:8 }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:10, color:C.muted, overflow:'hidden',
                              textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                  {b.home} vs {b.away}
                </div>
                <div style={{ fontSize:12, fontWeight:600, color:C.accent }}>{b.label}</div>
                <div style={{ fontSize:11, color:C.green }}>{b.confidence}% · {odd2(b.odds, b.estimated)}x</div>
              </div>
              <button onClick={() => onRemove(i)}
                style={{ background:'none', border:'none', color:C.muted,
                         cursor:'pointer', fontSize:20, padding:'0 4px', lineHeight:1 }}>×</button>
            </div>
          ))}

          {/* Combined odds */}
          <div style={{ display:'flex', justifyContent:'space-between', padding:'10px 0',
                        borderTop:`1px solid ${C.border}`, marginTop:4 }}>
            <span style={{ fontSize:12, color:C.muted }}>Combined odds</span>
            <span style={{ fontSize:22, fontWeight:800, color:C.teal }}>{combined.toFixed(2)}x</span>
          </div>

          {/* ── Stake calculator ────────────────────────────── */}
          <div style={{ marginTop:4 }}>
            <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase',
                          letterSpacing:.5, marginBottom:5 }}>Stake (ZMW)</div>
            <input
              type="number" min="0" placeholder="Enter stake…"
              value={stake} onChange={e => setStake(e.target.value)}
              style={{ width:'100%', boxSizing:'border-box', background:'#0a0e16',
                       border:`1px solid ${C.border}`, borderRadius:8, color:C.text,
                       padding:'9px 12px', fontSize:15, outline:'none' }}
            />
            {potential != null && (
              <div style={{ marginTop:8, padding:'12px 14px', borderRadius:8,
                            background:'#0d2018', border:`1px solid ${C.green}44` }}>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                  <span style={{ fontSize:11, color:C.muted }}>Potential return</span>
                  <span style={{ fontSize:20, fontWeight:800, color:C.green }}>
                    ZMW {potential.toFixed(2)}
                  </span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between' }}>
                  <span style={{ fontSize:11, color:C.muted }}>Profit</span>
                  <span style={{ fontSize:13, fontWeight:700, color:'#86efac' }}>
                    + ZMW {profit.toFixed(2)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button onClick={onClear}
            style={{ width:'100%', marginTop:10, padding:'8px 0', background:'transparent',
                     color:C.muted, border:`1px solid ${C.border}`, borderRadius:8,
                     cursor:'pointer', fontSize:12 }}>
            Clear all
          </button>
        </>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  PAGE
// ═════════════════════════════════════════════════════════════
export default function AnalyzerPage() {
  // Default to tomorrow so you're analysing upcoming matches, not today's
  const [startDate, setStartDate] = useState(localDate(0));
  const [endDate,   setEndDate]   = useState(localDate(0));
  const [league,    setLeague]    = useState('ALL');
  const [matches,   setMatches]   = useState([]);
  const [parlays,   setParlays]   = useState([]);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(null);
  const [tab,       setTab]       = useState('matches');
  const [bets,      setBets]      = useState([]);
  const [meta,      setMeta]      = useState(null);
  const [activeParlayRef, setActiveParlayRef] = useState(null);
  const [lastUpdated,     setLastUpdated]     = useState(null);
  const [refreshing,      setRefreshing]      = useState(false);
  const [focusedMatchId,  setFocusedMatchId]  = useState(null);

  // Jump from a parlay leg to the match's statistics panel
  const focusMatch = (matchId) => {
    setFocusedMatchId(matchId);
    setTab('matches');
  };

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

  // Hard refresh: clear server cache then reload fresh data
  const hardRefresh = async () => {
    setRefreshing(true);
    try { await fetch('/api/cache/clear', { method: 'POST' }); } catch {}
    await load();
    setRefreshing(false);
  };

  useEffect(() => { load(); }, []); // eslint-disable-line

  // Auto-refresh every 60 s when there are live matches
  useEffect(() => {
    if (!meta?.live || meta.live === 0) return;
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [meta?.live, startDate, endDate, league]); // eslint-disable-line

  const addBet = (match, rec) => setBets(prev=>{
    if (prev.find(b=>b.matchId===match.id&&b.betType===rec.type)) return prev;
    return [...prev,{matchId:match.id,home:match.home,away:match.away,betType:rec.type,label:rec.label,confidence:rec.confidence,odds:rec.odds,estimated:rec.estimated,date:match.date}];
  });
  const useParlay = p => {
    // Load selections into BetBuilder AND open SportyBet reference modal
    const betsFromParlay = (p.selections || p.legs || []).map(s => ({
      matchId: s.matchId, home: s.home, away: s.away,
      betType: s.betType || s.bettype, label: s.label,
      confidence: s.confidence, odds: s.odds, estimated: s.estimated, date: s.date,
    }));
    setBets(betsFromParlay);
    setActiveParlayRef(p); // triggers SportyBet modal
  };

  const inp  = { background:C.card, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, padding:'9px 12px', fontSize:13, outline:'none' };
  const tabB = a => ({ padding:'8px 20px', borderRadius:8, border:'none', cursor:'pointer', fontWeight:700, fontSize:13, background:a?C.blue:C.card, color:a?'#fff':C.muted });

  return (
    <div style={{ background:C.bg, minHeight:'100vh', color:C.text, padding:'20px 16px', fontFamily:'system-ui,sans-serif' }}>

      {/* SportyBet reference modal — shown after clicking "Use This Parlay" */}
      {activeParlayRef && (
        <SportybetModal parlay={activeParlayRef} onClose={() => setActiveParlayRef(null)} />
      )}

      <div style={{ maxWidth:1200, margin:'0 auto 20px' }}>
        <h1 style={{ margin:0, fontSize:24, fontWeight:800 }}>⚽ Parlay Analyzer</h1>
        <p style={{ margin:'4px 0 0', fontSize:13, color:C.muted }}>ESPN data · Form (last 5 all comps) · Records · H2H · Standings · DraftKings odds</p>
        {meta && (
          <div style={{ display:'flex', gap:6, marginTop:8, flexWrap:'wrap' }}>
            {[
              { label:`📊 ${meta.total} fixtures`, color:C.teal },
              meta.live      > 0 && { label:`🔴 ${meta.live} live`,       color:C.red    },
              meta.scheduled > 0 && { label:`⏰ ${meta.scheduled} upcoming`, color:C.blue   },
              meta.completed > 0 && { label:`✅ ${meta.completed} finished`, color:C.muted  },
            ].filter(Boolean).map(({label,color})=>(
              <span key={label} style={{ fontSize:10, padding:'3px 9px', borderRadius:10, border:`1px solid ${color}44`, color, background:color+'11' }}>{label}</span>
            ))}
          </div>
        )}
      </div>

      {/* Controls */}
      <div style={{ maxWidth:1200, margin:'0 auto 20px', display:'flex', gap:10, flexWrap:'wrap', alignItems:'flex-end' }}>
        {[['Start',startDate,setStartDate],['End',endDate,setEndDate]].map(([lbl,val,set])=>(
          <div key={lbl} style={{ display:'flex', flexDirection:'column', gap:4 }}>
            <span style={{ fontSize:11, color:C.muted, textTransform:'uppercase', letterSpacing:.5 }}>{lbl}</span>
            <input type="date" style={inp} value={val} onChange={e=>set(e.target.value)} />
          </div>
        ))}
        <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
          <span style={{ fontSize:11, color:C.muted, textTransform:'uppercase', letterSpacing:.5 }}>League</span>
          <select style={inp} value={league} onChange={e=>setLeague(e.target.value)}>
            {LEAGUES.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </div>
        <button onClick={load} disabled={loading}
          style={{ padding:'9px 24px', borderRadius:8, border:'none', cursor:'pointer',
                   background:loading?C.muted:C.blue, color:'#fff', fontWeight:700, fontSize:13 }}>
          {loading ? '⏳ Loading…' : '🔍 Analyze'}
        </button>
        {/* Hard refresh — clears server cache then reloads */}
        <button onClick={hardRefresh} disabled={loading || refreshing}
          title="Clear server cache and fetch fresh data from ESPN"
          style={{ padding:'9px 14px', borderRadius:8, border:`1px solid ${C.border}`,
                   cursor:'pointer', background:'transparent',
                   color:(loading||refreshing)?C.muted:C.subtle, fontSize:13 }}>
          {refreshing ? '⏳' : '🔄'}
        </button>
        {/* Last updated + live pulse */}
        {lastUpdated && (
          <div style={{ display:'flex', flexDirection:'column', gap:2, justifyContent:'flex-end' }}>
            {meta?.live > 0 && (
              <span style={{ fontSize:10, color:C.red, fontWeight:700, display:'flex', alignItems:'center', gap:4 }}>
                <span style={{ width:6, height:6, borderRadius:'50%', background:C.red,
                               display:'inline-block', animation:'pulse 1.4s infinite' }} />
                {meta.live} LIVE · auto-refresh 60s
              </span>
            )}
            <span style={{ fontSize:10, color:C.muted }}>
              Updated {lastUpdated.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}
            </span>
          </div>
        )}
      </div>

      {error && <div style={{ maxWidth:1200, margin:'0 auto 16px', padding:'12px 16px', background:'#1f0a0a', border:'1px solid #7f1d1d', borderRadius:8, color:'#fca5a5', fontSize:13 }}>⚠️ {error}</div>}

      <div className="analyzer-grid">
        <div>
          <div style={{ display:'flex', gap:6, marginBottom:14, alignItems:'center' }}>
            <button style={tabB(tab==='matches')} onClick={()=>setTab('matches')}>Matches ({matches.length})</button>
            <button style={tabB(tab==='parlays')} onClick={()=>setTab('parlays')}>Parlays ({parlays.length})</button>
          </div>

          {loading && (
            <div style={{ textAlign:'center', padding:60, color:C.muted }}>
              <div style={{ fontSize:36, marginBottom:14 }}>⏳</div>
              <div style={{ fontSize:14 }}>Fetching fixtures + ESPN summaries…</div>
              <div style={{ fontSize:12, marginTop:8 }}>Scoreboard → Summary per fixture (all leagues in parallel)</div>
            </div>
          )}

          {!loading&&tab==='matches'&&matches.length===0&&(
            <div style={{ ...card({ padding:60, textAlign:'center' }) }}>
              <div style={{ fontSize:44, marginBottom:12 }}>🔍</div>
              <div style={{ fontSize:15, fontWeight:600 }}>No fixtures found</div>
              <div style={{ fontSize:13, color:C.muted, marginTop:6 }}>Try a different date or league</div>
            </div>
          )}

          {!loading&&tab==='matches'&&matches.map(m=>(
            <MatchCard
              key={m.id}
              match={m}
              onAdd={addBet}
              focused={m.id === focusedMatchId}
              onFocusHandled={() => setFocusedMatchId(null)}
            />
          ))}

          {!loading&&tab==='parlays'&&parlays.length===0&&(
            <div style={{ ...card({ padding:60, textAlign:'center' }) }}>
              <div style={{ fontSize:44, marginBottom:12 }}>🎯</div>
              <div style={{ fontWeight:600 }}>No parlays yet</div>
              <div style={{ fontSize:13, color:C.muted, marginTop:6 }}>Analyze a date with upcoming fixtures</div>
            </div>
          )}
          {!loading&&tab==='parlays'&&parlays.map(p=>(
            <ParlayCard key={p.id} parlay={p} onUse={useParlay} onFocusMatch={focusMatch} />
          ))}
        </div>

        <BetBuilder bets={bets} onRemove={i=>setBets(prev=>prev.filter((_,j)=>j!==i))} onClear={()=>setBets([])} />
      </div>
    </div>
  );
}
