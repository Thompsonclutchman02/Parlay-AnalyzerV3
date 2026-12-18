import { useEffect, useRef, useState } from 'react';
import { useBets } from '../context/BetContext';
import { IconCopy, IconShare, IconX, IconShield, IconAlert, IconExternal, IconCheck, IconLog } from './Icons';

export const ODDS_MIN = 4.0;
export const ODDS_MAX = 9.0;
const SITE = 'parlayanalyzer-nine.vercel.app';
const STAKE_KEY = 'parlay-analyzer-stake';
const BOOK_KEY  = 'parlay-analyzer-bookmaker';
const PLACED_KEY = 'parlay-analyzer-placed';

// Bookmakers friends use in Zambia. None of them accept a betslip from
// another site, so "placing" = open the site + tick picks off one by one.
export const BOOKMAKERS = [
  { id: 'sportybet', name: 'SportyBet', url: 'https://www.sportybet.com/zm/sport/football' },
  { id: 'betway',    name: 'Betway',    url: 'https://www.betway.co.zm' },
  { id: 'betpawa',   name: 'betPawa',   url: 'https://www.betpawa.co.zm' },
  { id: '1xbet',     name: '1xBet',     url: 'https://1xbet.com' },
];
const ls = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
             set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

// Market names as bookmakers label them, so friends know what to tap.
export const SPORTYBET_MARKETS = {
  home_win: '1X2 → Home',
  away_win: '1X2 → Away',
  dc_home:  'Double Chance → 1X',
  dc_away:  'Double Chance → X2',
  over15:   'Over/Under → Over 1.5',
  over25:   'Over/Under → Over 2.5',
  btts:     'Both Teams to Score → Yes',
  btts_no:  'Both Teams to Score → No',
  draw:     '1X2 → Draw',
  dc_12:    'Double Chance → 12',
  under15:  'Over/Under → Under 1.5',
  under25:  'Over/Under → Under 2.5',
  over35:   'Over/Under → Over 3.5',
  under35:  'Over/Under → Under 3.5',
  home_o05: 'Home Team Over/Under → Over 0.5',
  home_o15: 'Home Team Over/Under → Over 1.5',
  away_o05: 'Away Team Over/Under → Over 0.5',
  away_o15: 'Away Team Over/Under → Over 1.5',
};
export const marketName = b => SPORTYBET_MARKETS[b.betType] || b.label;
const slipKey = bets => bets.map(b => `${b.matchId}:${b.betType}`).join('|');

const f2 = v => (+v || 0).toFixed(2);
export const money = v => `K${(+v || 0).toLocaleString('en-ZM', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const oddsTxt = (b) => `${b.estimated ? '≈' : ''}${f2(b.odds)}`;

export function slipSummary(bets) {
  const total = bets.reduce((a, b) => a * (+b.odds || 1), 1);
  const hit = bets.reduce((a, b) => a * ((+b.confidence || 0) / 100), 1) * 100;
  return { total, hit, inWindow: total >= ODDS_MIN && total <= ODDS_MAX };
}

function slipText(bets, total, stake) {
  const legs = bets.map((s, i) =>
    `${i + 1}. ${s.home} vs ${s.away}\n   ${s.label} · ${marketName(s)} @ ${oddsTxt(s)}`
  ).join('\n');
  const st = stake > 0 ? `\nK${stake} returns ${money(stake * total)}` : '';
  return `My ticket · ${f2(total)}x\n\n${legs}\n${st}\n\nBuilt with ${SITE}`;
}

// ── Share image (1080×1350) drawn on a canvas, shared as a PNG ─────────────
async function ticketImage(bets, total, stake) {
  try { await document.fonts?.load('600 40px Geist'); } catch { /* fall back to system font */ }
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (w, s) => `${w} ${s}px Geist, system-ui, sans-serif`;
  g.fillStyle = '#0E1113'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  let lx = 80;
  try {
    const logo = new Image(); logo.src = '/logo.svg';
    await logo.decode(); g.drawImage(logo, 80, 74, 60, 60); lx = 158;
  } catch { /* logo is optional */ }
  g.font = F(700, 40); g.fillStyle = '#ECEFF1'; g.fillText('Parlay', lx, 120);
  const pw = g.measureText('Parlay').width; g.fillStyle = '#C6F432'; g.fillText('Analyzer', lx + pw, 120);
  g.font = F(500, 30); g.fillStyle = '#8B959E'; g.textAlign = 'right';
  g.fillText(new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }), W - 80, 120);
  g.textAlign = 'left';
  g.font = F(500, 32); g.fillStyle = '#8B959E'; g.fillText(`${bets.length}-leg ticket`, 80, 230);
  g.font = F(600, 200); g.fillStyle = '#C6F432'; g.fillText(`${f2(total)}×`, 72, 420);
  let y = 500;
  const rowH = Math.min(120, 620 / Math.max(bets.length, 1));
  bets.forEach((b, i) => {
    g.fillStyle = '#22282D'; g.fillRect(80, y, W - 160, 2);
    g.font = F(500, 28); g.fillStyle = '#8B959E'; g.fillText(String(i + 1), 80, y + rowH * 0.58);
    g.font = F(600, Math.min(38, rowH * 0.34)); g.fillStyle = '#ECEFF1'; g.fillText(b.label, 130, y + rowH * 0.45);
    g.font = F(400, Math.min(28, rowH * 0.25)); g.fillStyle = '#8B959E'; g.fillText(`${b.home} v ${b.away}`.slice(0, 44), 130, y + rowH * 0.8);
    g.font = F(600, Math.min(40, rowH * 0.36)); g.fillStyle = '#ECEFF1'; g.textAlign = 'right';
    g.fillText(oddsTxt(b), W - 80, y + rowH * 0.6); g.textAlign = 'left';
    y += rowH;
  });
  const by = H - 250;
  g.fillStyle = '#161A1D'; g.beginPath(); g.roundRect(80, by, W - 160, 150, 28); g.fill();
  g.font = F(500, 28); g.fillStyle = '#8B959E';
  g.fillText(stake > 0 ? `K${stake} stake returns` : 'Combined odds', 120, by + 58);
  g.font = F(600, 56); g.fillStyle = '#ECEFF1';
  g.fillText(stake > 0 ? money(stake * total) : `${f2(total)}×`, 120, by + 120);
  g.font = F(500, 26); g.fillStyle = '#8B959E'; g.textAlign = 'center';
  g.fillText(`Build your own at ${SITE} · bet responsibly, 18+`, W / 2, H - 50);
  return new Promise(res => c.toBlob(res, 'image/png'));
}

// ── Slip body (shared by desktop panel and phone sheet) ───────────────────
function SlipBody({ bets, onRemove, onClear, notify, onEdit }) {
  const [stake, setStake] = useState(() => {
    try { return localStorage.getItem(STAKE_KEY) || '50'; } catch { return '50'; }
  });
  useEffect(() => { try { localStorage.setItem(STAKE_KEY, stake); } catch { /* private mode */ } }, [stake]);

  const { total, hit, inWindow } = slipSummary(bets);
  const s = parseFloat(stake) || 0;
  const bump = n => setStake(String(Math.max(0, s + n)));

  const { addBet, bets: logged } = useBets();
  const [bookId, setBookId] = useState(() => ls.get(BOOK_KEY, 'sportybet'));
  const book = BOOKMAKERS.find(b => b.id === bookId) || BOOKMAKERS[0];
  const pickBook = id => { setBookId(id); ls.set(BOOK_KEY, id); };
  const [placing, setPlacing] = useState(false);
  const key = slipKey(bets);
  const [ticked, setTicked] = useState(() => { try { const v = JSON.parse(ls.get(PLACED_KEY, '{}')); return v.key === key ? v.ticked : []; } catch { return []; } });
  useEffect(() => { ls.set(PLACED_KEY, JSON.stringify({ key, ticked })); }, [key, ticked]);
  useEffect(() => { setTicked(t => t.filter(id => bets.some(b => `${b.matchId}:${b.betType}` === id))); }, [key]); // eslint-disable-line
  const isLogged = logged.some(b => b.slipKey === key && b.result === 'Pending');

  const copyText = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); notify(msg); }
    catch { notify('Copy failed. Long-press to select the text instead.'); }
  };
  const copy = () => copyText(slipText(bets, total, s), 'Picks copied. Paste them in WhatsApp or keep them next to your betting app.');
  const openBook = () => { window.open(book.url, '_blank', 'noopener'); };
  const logBet = () => {
    if (!s) return notify('Enter a stake first.');
    addBet({
      description: `${bets.length}-leg ticket · ${book.name}`,
      selections: bets.map(b => `${b.home} v ${b.away}: ${b.label} @${f2(b.odds)}`).join(' | '),
      odds: +f2(total), stake: s, date: new Date().toLocaleDateString('en-CA'), result: 'Pending',
      bookmaker: book.name, slipKey: key,
      // Structured legs let the log settle itself after full time
      legs: bets.map(b => ({ eventId: String(b.matchId), type: b.betType, home: b.home, away: b.away,
                             label: b.label, odds: b.odds, confidence: b.confidence, estimated: !!b.estimated,
                             date: b.date, status: 'pending' })),
    });
    notify('Logged as Pending. It settles itself after full time.');
  };
  const tick = id => setTicked(t => (t.includes(id) ? t.filter(x => x !== id) : [...t, id]));
  const share = async () => {
    const blob = await ticketImage(bets, total, s);
    if (!blob) return notify('Could not create the image.');
    const file = new File([blob], 'parlay-ticket.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text: `My ${f2(total)}x ticket · ${SITE}` }); } catch { /* user closed share sheet */ }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'parlay-ticket.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      notify('Ticket image downloaded.');
    }
  };

  if (!bets.length) {
    return (
      <div style={{ padding: '28px 6px', textAlign: 'center' }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>Your slip is empty</div>
        <p style={{ margin: '6px auto 0', maxWidth: 240, fontSize: 13, lineHeight: '19px', color: 'var(--muted)' }}>
          Tap the odds on any match to add a pick, or use a suggested parlay.
        </p>
      </div>
    );
  }

  const need = total < ODDS_MIN;

  if (placing) {
    const done = ticked.length;
    return (
      <>
        <p style={{ margin: 0, fontSize: 13, lineHeight: '19px', color: 'var(--soft-dim)' }}>
          {book.name} can't receive a slip from another site, so add each pick yourself. Copy the team name, search it on {book.name}, tap the market, then tick it here.
        </p>
        <button className="btn-accent" onClick={openBook}><IconExternal size={17} />Open {book.name}</button>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {bets.map((b, i) => {
            const id = `${b.matchId}:${b.betType}`, on = ticked.includes(id);
            return (
              <li key={id} className="leg" style={{ alignItems: 'flex-start', opacity: on ? 0.6 : 1, transition: 'opacity 200ms var(--ease-out)' }}>
                <button onClick={() => tick(id)} aria-pressed={on} aria-label={`${on ? 'Untick' : 'Tick'} pick ${i + 1}`}
                  style={{ width: 28, height: 28, flex: 'none', marginTop: 2, borderRadius: 8, cursor: 'pointer', border: `1.5px solid ${on ? 'var(--accent)' : '#46505A'}`, background: on ? 'var(--accent)' : 'transparent', color: 'var(--accent-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {on && <IconCheck size={14} />}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, textDecoration: on ? 'line-through' : 'none' }}>{b.home} v {b.away}</div>
                  <div style={{ fontSize: 13, color: 'var(--soft-dim)', marginTop: 2 }}>{marketName(b)} <span className="num" style={{ color: 'var(--white)' }}>@ {oddsTxt(b)}</span></div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    <button className="more-btn" onClick={() => copyText(b.home, `Copied "${b.home}". Paste it in ${book.name}'s search.`)}>Copy "{b.home}"</button>
                    <button className="more-btn" onClick={() => copyText(b.away, `Copied "${b.away}".`)}>Copy "{b.away}"</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}><span className="num" style={{ color: 'var(--white)' }}>{done} of {bets.length}</span> added on {book.name} · stake <span className="num" style={{ color: 'var(--white)' }}>K{s}</span> · returns <span className="num" style={{ color: 'var(--accent)' }}>{money(s * total)}</span></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-ghost" style={{ flex: 1 }} onClick={() => setPlacing(false)}>Back to slip</button>
          <button className="btn-accent" style={{ flex: 1.4 }} onClick={logBet} disabled={isLogged}>
            {isLogged ? <><IconCheck size={16} />Logged</> : <><IconLog size={17} />Placed · log bet</>}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {bets.map((b, i) => (
          <li key={`${b.matchId}-${b.betType}`} className="leg" style={{ padding: 0, gap: 0 }}>
            <button className="leg-edit" onClick={() => onEdit?.(i)} aria-label={`Change pick ${i + 1}: ${b.label}, ${b.home} v ${b.away}`}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.home} v {b.away}</div>
                <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{b.label}</div>
                <div className="leg-hint">Tap to change</div>
              </div>
              <span className="num" style={{ fontSize: 12, color: b.confidence >= 70 ? 'var(--accent)' : 'var(--warn)' }}>{b.confidence}%</span>
              <span className="num" style={{ fontSize: 16, fontWeight: 600, minWidth: 44, textAlign: 'right' }} title={b.estimated ? 'Model estimate. Check the real price on SportyBet.' : undefined}>{oddsTxt(b)}</span>
            </button>
            <button className="icon-btn" style={{ width: 32, height: 32, border: 0 }} aria-label={`Remove ${b.label}, ${b.home} v ${b.away}`} onClick={() => onRemove(i)}><IconX /></button>
          </li>
        ))}
      </ol>

      <div style={{ padding: '11px 12px', borderRadius: 12, border: `1px ${need ? 'dashed #3A4248' : 'solid var(--border-hi)'}`, display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, lineHeight: '18px', color: 'var(--soft-dim)' }}>
        <span style={{ color: inWindow ? 'var(--accent)' : 'var(--warn)', display: 'flex', flex: 'none' }}>{inWindow ? <IconShield /> : <IconAlert />}</span>
        <span>
          {inWindow && <>Inside the 4.0–9.0× target · model hit chance <strong className="num" style={{ color: 'var(--white)' }}>{hit.toFixed(1)}%</strong></>}
          {need && <>At <span className="num">{f2(total)}×</span>. Add more picks to reach the 4.0× minimum.</>}
          {total > ODDS_MAX && <>Above the 9.0× target. Remove a pick to lower the risk.</>}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
        <div>
          <label htmlFor="stake" style={{ fontSize: 12, color: 'var(--muted)' }}>Stake (ZMW)</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <input id="stake" className="stake-input" inputMode="decimal" value={stake}
              onChange={e => setStake(e.target.value.replace(/[^0-9.]/g, ''))} />
            <button className="btn-ghost num" style={{ height: 44, padding: '0 10px', fontSize: 13 }} onClick={() => bump(20)}>+20</button>
            <button className="btn-ghost num" style={{ height: 44, padding: '0 10px', fontSize: 13 }} onClick={() => bump(100)}>+100</button>
          </div>
        </div>
        <div style={{ textAlign: 'right', marginLeft: 'auto' }}>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Odds <span className="num" style={{ color: 'var(--white)' }}>{f2(total)}×</span></div>
          <div className="num" style={{ fontSize: 28, fontWeight: 600, color: 'var(--accent)', letterSpacing: '-0.02em', lineHeight: '34px' }}>{money(s * total)}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>potential payout</div>
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Place on</div>
        <div className="chips" role="radiogroup" aria-label="Bookmaker">
          {BOOKMAKERS.map(bk => (
            <button key={bk.id} role="radio" aria-checked={bk.id === book.id} className={`chip${bk.id === book.id ? ' accent-on' : ''}`} style={{ height: 34 }} onClick={() => pickBook(bk.id)}>{bk.name}</button>
          ))}
        </div>
      </div>
      <button className="btn-accent" onClick={() => setPlacing(true)}>Place on {book.name}</button>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
        <button className="btn-ghost" style={{ height: 44, fontSize: 13, padding: 0 }} onClick={copy}><IconCopy size={16} />Copy</button>
        <button className="btn-ghost" style={{ height: 44, fontSize: 13, padding: 0 }} onClick={share}><IconShare size={16} />Share</button>
        <button className="btn-ghost" style={{ height: 44, fontSize: 13, padding: 0 }} onClick={logBet} disabled={isLogged} aria-label={isLogged ? 'Already logged' : 'Log this bet in your Bet log'}>
          {isLogged ? <><IconCheck size={14} />Logged</> : <><IconLog size={16} />Log bet</>}
        </button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={onClear} style={{ background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer', fontSize: 12, padding: 8 }}>Clear slip</button>
      </div>
    </>
  );
}

function SlipHeader({ count, onClose }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>
        Your slip <span className="num" style={{ color: 'var(--muted)', fontWeight: 500, fontSize: 15 }}>· {count}</span>
      </h2>
      {onClose && <button className="icon-btn" aria-label="Close slip" onClick={onClose}><IconX /></button>}
    </div>
  );
}

// ── Desktop panel ─────────────────────────────────────────────────────────
export function SlipPanel(props) {
  return (
    <aside className="slip-panel" aria-label="Bet slip">
      <div className="slip"><SlipHeader count={props.bets.length} /><SlipBody {...props} /></div>
    </aside>
  );
}

// ── Phone: floating bar + drag-to-dismiss sheet ───────────────────────────
export function SlipSheet({ open, setOpen, ...props }) {
  const sheet = useRef(null);
  const drag = useRef(null);
  const { total } = slipSummary(props.bets);

  useEffect(() => {
    if (!open) return;
    const onKey = e => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [open, setOpen]);

  const down = e => { drag.current = { y: e.clientY, t: performance.now() }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = e => {
    if (!drag.current || !sheet.current) return;
    const dy = Math.max(0, e.clientY - drag.current.y);
    sheet.current.style.transition = 'none';
    sheet.current.style.transform = `translateY(${dy}px)`;
  };
  const up = e => {
    if (!drag.current || !sheet.current) return;
    const dy = Math.max(0, e.clientY - drag.current.y);
    const v = dy / (performance.now() - drag.current.t);
    drag.current = null;
    sheet.current.style.transition = 'transform 300ms var(--ease-out)';
    if (dy > 120 || v > 0.4) {
      sheet.current.style.transform = 'translateY(100%)';
      setTimeout(() => setOpen(false), 280);
    } else sheet.current.style.transform = '';
  };

  return (
    <>
      {props.bets.length > 0 && !open && (
        <button className="slip-bar" onClick={() => setOpen(true)} aria-label={`Review slip, ${props.bets.length} picks, ${total.toFixed(2)} times`}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="num" style={{ width: 26, height: 26, borderRadius: 13, background: 'var(--accent-ink)', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>{props.bets.length}</span>
            Review slip
          </span>
          <span className="num" style={{ fontSize: 20 }}>{total.toFixed(2)}×</span>
        </button>
      )}
      {open && (
        <>
          <div className="sheet-backdrop" onClick={() => setOpen(false)} />
          <section ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-label="Bet slip">
            <div className="grip-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><div className="grip" /></div>
            <div className="slip"><SlipHeader count={props.bets.length} onClose={() => setOpen(false)} /><SlipBody {...props} /></div>
          </section>
        </>
      )}
    </>
  );
}
