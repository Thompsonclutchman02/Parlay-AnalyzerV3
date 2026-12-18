import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBets } from '../context/BetContext';
import { IconCheck, IconX, IconPlus, IconChevron, IconLog } from '../components/Icons';

const localDate = () => new Date().toLocaleDateString('en-CA');
const money = v => `K${(+v || 0).toLocaleString('en-ZM', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const niceDate = d => { try { return new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); } catch { return d; } };

// Progress line for a pending ticket, from each leg's settled status
function progressText(legs) {
  const c = k => legs.filter(l => (l.status || 'pending') === k).length;
  const parts = [`${c('won')} of ${legs.length} won`];
  if (c('lost')) parts.push(`${c('lost')} lost`);
  if (c('void')) parts.push(`${c('void')} void`);
  if (c('manual')) parts.push(`${c('manual')} to check`);
  if (c('pending')) parts.push(`${c('pending')} to play`);
  return parts.join(' · ');
}

// Split a legacy "a | b | c" selections string into display lines
const legacyLegs = s => String(s || '').split('|').map(x => x.trim()).filter(Boolean);

export default function LogPage() {
  const { bets, stats, addBet, deleteBet, updateBet, restoreBet } = useBets();

  const blankForm = { description: '', selections: '', odds: '', stake: '', date: localDate() };
  const [form,   setForm]   = useState(blankForm);
  const [err,    setErr]    = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState(() => (bets.some(b => b.result === 'Pending') ? 'Pending' : 'All'));
  const [editing, setEditing] = useState(null);
  const [toast, setToast] = useState(null);
  const toastT = useRef(null);
  const notify = (msg, action) => { setToast({ msg, action }); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), action ? 5000 : 2600); };

  const remove = bet => {
    const index = bets.findIndex(b => b.id === bet.id);
    deleteBet(bet.id);
    notify('Bet removed.', { label: 'Undo', run: () => { restoreBet(bet, index); setToast(null); } });
  };
  // Setting a result by hand stops auto-settle for that ticket; back to Pending lets it settle again
  const setResult = (bet, r) => updateBet(bet.id, { result: r, manual: r !== 'Pending', autoSettled: false });

  // ── Parse mode state ─────────────────────────────────────────
  // 'url'  → paste SportyBet share link
  // 'text' → paste raw bet text copied from the share page
  const [mode,        setMode]        = useState('url');
  const [urlInput,    setUrlInput]    = useState('');
  const [textInput,   setTextInput]   = useState('');
  const [loading,     setLoading]     = useState(false);
  const [status,      setStatus]      = useState(null);  // { ok, message, hint? }
  const [parsed,      setParsed]      = useState(null);  // server response

  function handleChange(e) {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));
  }

  // ── Fill form from server parse result ────────────────────────
  function applyParsed(data) {
    setParsed(data);
    setForm(prev => ({
      ...prev,
      description: data.description || prev.description,
      selections:  data.selections  || prev.selections,
      odds:        data.totalOdds  != null ? String(data.totalOdds) : prev.odds,
      stake:       data.stake      != null ? String(data.stake)     : prev.stake,
      date:        data.date        || prev.date,
    }));
  }

  // ── Mode A: parse from share URL ─────────────────────────────
  async function parseUrl() {
    if (!urlInput.trim()) return;
    setLoading(true); setStatus(null); setParsed(null);
    try {
      const r    = await fetch(`/api/sportybet/parse?url=${encodeURIComponent(urlInput.trim())}`);
      const data = await r.json();
      if (!r.ok || !data.ok) {
        // Auto-switch to text mode so user sees the next step immediately
        setStatus({
          ok: false,
          message: data.error || 'Could not auto-fetch bet data.',
          hint: data.hint || 'Switch to "Paste bet text" mode below.',
        });
        setMode('text');   // ← auto-switch
        return;
      }
      applyParsed(data);
      setStatus({ ok: true, message: `Loaded: ${data.legCount || ''} legs · ${data.totalOdds ? data.totalOdds + 'x' : ''}` });
    } catch (e) {
      setStatus({ ok: false, message: `Network error: ${e.message}` });
      setMode('text');
    } finally {
      setLoading(false);
    }
  }

  // ── Mode B: parse pasted bet text ────────────────────────────
  async function parseText() {
    if (!textInput.trim()) return;
    setLoading(true); setStatus(null); setParsed(null);
    try {
      const r    = await fetch('/api/sportybet/parse-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textInput }),
      });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setStatus({ ok: false, message: data.error || 'Parse failed.', hint: data.hint });
        return;
      }
      applyParsed(data);
      setStatus({ ok: true, message: `Parsed ${data.legCount} leg${data.legCount !== 1 ? 's' : ''} · ${data.totalOdds ? data.totalOdds + 'x odds' : 'check odds below'}` });
    } catch (e) {
      setStatus({ ok: false, message: `Network error: ${e.message}` });
    } finally {
      setLoading(false);
    }
  }

  // ── Add bet ───────────────────────────────────────────────────
  function handleAdd(e) {
    e.preventDefault();
    if (!form.description || !form.odds || !form.stake) { setErr('Fill in all required fields.'); return; }
    if (isNaN(form.odds) || isNaN(form.stake))          { setErr('Odds and stake must be numbers.'); return; }

    const result = parsed?.result === 'Win' ? 'Win' : parsed?.result === 'Loss' ? 'Loss' : 'Pending';
    addBet({ ...form, odds: parseFloat(form.odds), stake: parseFloat(form.stake), result });
    setForm(blankForm); setErr('');
    setUrlInput(''); setTextInput(''); setStatus(null); setParsed(null);
    setFormOpen(false); setFilter(result === 'Pending' ? 'Pending' : 'All');
    notify('Bet added to your log.');
  }


  const counts = { All: bets.length, Pending: stats.pending, Win: stats.wins, Loss: stats.losses };
  const filtered = bets.filter(b => filter === 'All' || b.result === filter).slice().reverse();
  const potentialReturn = form.odds && form.stake ? parseFloat(form.odds) * parseFloat(form.stake) : null;
  const settled = stats.wins + stats.losses;

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <header style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>Bet log</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
            Tickets logged from your slip settle themselves after full time.
          </p>
        </div>
        <button className="btn-ghost" style={{ height: 42 }} onClick={() => setFormOpen(o => !o)} aria-expanded={formOpen}>
          <IconPlus size={14} />Log a bet manually
        </button>
      </header>

      {/* Stat strip */}
      <section aria-label="Your record" className="stat-strip">
        <Stat label="P&L" value={settled ? `${+stats.profit >= 0 ? '+' : '−'}${money(Math.abs(stats.profit))}` : '—'} sub={settled ? null : 'Shows once a bet settles'} tone={!settled ? null : +stats.profit >= 0 ? 'win' : 'loss'} big />
        <Stat label="Win rate" value={settled ? `${stats.winRate}%` : '—'} sub={settled ? `${stats.wins} won · ${stats.losses} lost` : 'No settled bets yet'} />
        <Stat label="ROI" value={settled ? `${stats.roi}%` : '—'} sub={`Staked ${money(stats.staked)}`} />
        <Stat label="Pending" value={stats.pending} tone={stats.pending ? 'pending' : null} />
      </section>

      {/* Manual form (collapsed) */}
      {formOpen && (
        <section className="log-form" aria-label="Log a bet manually">
          <div className="import-box">
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Import from SportyBet</h2>
            <div className="seg" role="tablist" aria-label="Import method" style={{ margin: '10px 0' }}>
              <button role="tab" aria-selected={mode === 'url'} onClick={() => { setMode('url'); setStatus(null); }}>Share link</button>
              <button role="tab" aria-selected={mode === 'text'} onClick={() => { setMode('text'); setStatus(null); }}>Paste bet text</button>
            </div>
            {mode === 'url' && (
              <>
                <p className="hint">On SportyBet, open your bet, tap Share, copy the link and paste it here.</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="url" value={urlInput} aria-label="SportyBet share link"
                    onChange={e => { setUrlInput(e.target.value); setStatus(null); }}
                    onKeyDown={e => e.key === 'Enter' && parseUrl()}
                    placeholder="https://www.sportybet.com/?shareCode=…" className="form-input" style={{ flex: 1, minWidth: 0 }} />
                  <button onClick={parseUrl} disabled={loading || !urlInput.trim()} className="btn-accent" style={{ height: 42 }}>{loading ? 'Reading…' : 'Import'}</button>
                </div>
              </>
            )}
            {mode === 'text' && (
              <>
                <p className="hint">Open the SportyBet share link, select all the text on the page, copy it, and paste it here.</p>
                <textarea value={textInput} aria-label="SportyBet bet text"
                  onChange={e => { setTextInput(e.target.value); setStatus(null); }}
                  placeholder="Paste the full text from your SportyBet share page…" className="form-input" rows={5} style={{ resize: 'vertical' }} />
                <button onClick={parseText} disabled={loading || !textInput.trim()} className="btn-accent" style={{ width: '100%', marginTop: 8, height: 44 }}>{loading ? 'Reading…' : 'Import pasted text'}</button>
              </>
            )}
            {status && (
              <div role="status" style={{ marginTop: 10, fontSize: 13, lineHeight: '18px', color: status.ok ? 'var(--win)' : 'var(--loss)' }}>
                {status.message}
                {status.hint && <div style={{ color: 'var(--muted)', marginTop: 4 }}>{status.hint}</div>}
              </div>
            )}
            {parsed?.rawSelections?.length > 0 && (
              <ol style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--soft-dim)', lineHeight: '20px' }}>
                {parsed.rawSelections.map((s, i) => (
                  <li key={i}>{s.home && s.away && <strong style={{ color: 'var(--white)', fontWeight: 600 }}>{s.home} v {s.away}</strong>} {s.pick}{s.odds > 1 && <span className="num"> @{s.odds}</span>}</li>
                ))}
              </ol>
            )}
          </div>

          <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field"><label htmlFor="f-desc">Name *</label>
              <input id="f-desc" name="description" value={form.description} onChange={handleChange} placeholder="e.g. Saturday 4-leg" className="form-input" /></div>
            <div className="form-field"><label htmlFor="f-sel">Picks</label>
              <textarea id="f-sel" name="selections" value={form.selections} onChange={handleChange} placeholder="Man City win | Arsenal or draw | Over 1.5" className="form-input" rows={3} style={{ resize: 'vertical' }} />
              <span className="hint" style={{ margin: 0 }}>Separate picks with |</span></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
              <div className="form-field"><label htmlFor="f-odds">Total odds *</label>
                <input id="f-odds" name="odds" inputMode="decimal" value={form.odds} onChange={handleChange} placeholder="4.85" className="form-input" /></div>
              <div className="form-field"><label htmlFor="f-stake">Stake (K) *</label>
                <input id="f-stake" name="stake" inputMode="decimal" value={form.stake} onChange={handleChange} placeholder="250" className="form-input" /></div>
            </div>
            <div className="form-field"><label htmlFor="f-date">Date</label>
              <input id="f-date" name="date" type="date" value={form.date} onChange={handleChange} className="form-input" /></div>
            {potentialReturn > 0 && <div style={{ fontSize: 14, color: 'var(--soft-dim)' }}>Returns <strong className="num" style={{ color: 'var(--accent)' }}>{money(potentialReturn)}</strong> · profit <span className="num">{money(potentialReturn - parseFloat(form.stake))}</span></div>}
            {err && <div role="alert" style={{ color: 'var(--loss)', fontSize: 13 }}>{err}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn-accent" style={{ flex: 1 }}>Add to log</button>
              <button type="button" className="btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            </div>
          </form>
        </section>
      )}

      {/* Filters */}
      {bets.length > 0 && (
        <nav className="chips" aria-label="Filter bets" style={{ margin: '20px 0 12px' }}>
          {[['Pending', 'Pending'], ['Win', 'Won'], ['Loss', 'Lost'], ['All', 'All']].map(([k, label]) => (
            <button key={k} className={`chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {label} <span className="num" style={{ opacity: 0.6, marginLeft: 4 }}>{counts[k]}</span>
            </button>
          ))}
        </nav>
      )}

      {/* History */}
      {bets.length === 0 ? (
        <div className="log-empty">
          <div style={{ width: 52, height: 52, borderRadius: 14, background: 'var(--bg-card-hi)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}><IconLog size={24} /></div>
          <h2 style={{ margin: '14px 0 0', fontSize: 18, fontWeight: 600 }}>No bets logged yet</h2>
          <p style={{ margin: '6px auto 0', maxWidth: 320, fontSize: 14, lineHeight: '20px', color: 'var(--muted)' }}>Build a ticket on Matches, then tap <strong style={{ color: 'var(--white)' }}>Log bet</strong> in your slip. It will settle itself when the games finish.</p>
          <Link to="/analyzer" className="btn-accent" style={{ marginTop: 18, textDecoration: 'none' }}>Build a ticket</Link>
          <button className="btn-ghost" style={{ marginTop: 8, border: 0, height: 40 }} onClick={() => setFormOpen(true)}>or log one manually</button>
        </div>
      ) : filtered.length === 0 ? (
        <p style={{ padding: '32px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>No {filter === 'Win' ? 'won' : filter === 'Loss' ? 'lost' : 'pending'} bets.</p>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(bet => <BetCard key={bet.id} bet={bet} onResult={setResult} onDelete={remove} onEdit={() => setEditing(bet)} />)}
        </ol>
      )}

      {editing && <EditBet bet={editing} onClose={() => setEditing(null)} onSave={patch => { updateBet(editing.id, patch); setEditing(null); notify('Bet updated.'); }} />}

      {toast && (
        <div className="toast" role="status" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {toast.msg}
          {toast.action && <button onClick={toast.action.run} style={{ background: 'none', border: 0, color: '#4B6200', fontWeight: 700, fontSize: 14, cursor: 'pointer', padding: 0 }}>{toast.action.label}</button>}
        </div>
      )}
    </div>
  );
}

// ── Stat ───────────────────────────────────────────────────────
function Stat({ label, value, sub, tone, big }) {
  const color = tone === 'win' ? 'var(--win)' : tone === 'loss' ? 'var(--loss)' : tone === 'pending' ? 'var(--pending)' : 'var(--white)';
  return (
    <div className={`stat${big ? ' big' : ''}`}>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</div>
      <div className="num" style={{ fontSize: big ? 26 : 20, fontWeight: 600, color, marginTop: 2, letterSpacing: '-0.02em' }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

// ── BetCard ────────────────────────────────────────────────────
const STATUS_UI = {
  won:     { label: 'Won',        color: 'var(--win)' },
  lost:    { label: 'Lost',       color: 'var(--loss)' },
  void:    { label: 'Void (postponed or cancelled)', color: 'var(--muted)' },
  manual:  { label: 'Check this one yourself', color: 'var(--pending)' },
  pending: { label: 'Not finished', color: 'var(--muted)' },
};
function LegMark({ s }) {
  if (s === 'won')  return <span className="leg-mark" style={{ background: 'var(--win)', color: '#0E1113' }}><IconCheck size={11} /></span>;
  if (s === 'lost') return <span className="leg-mark" style={{ background: 'var(--loss)', color: '#0E1113' }}><IconX size={11} /></span>;
  if (s === 'void') return <span className="leg-mark" style={{ background: '#2E353B', color: 'var(--soft-dim)', fontSize: 13, fontWeight: 700 }}>–</span>;
  if (s === 'manual') return <span className="leg-mark" style={{ border: '2px solid var(--pending)', color: 'var(--pending)', fontSize: 11, fontWeight: 700 }}>?</span>;
  return <span className="leg-mark" style={{ border: '2px solid #3A4248' }} />;
}

function BetCard({ bet, onResult, onDelete, onEdit }) {
  const [open, setOpen] = useState(bet.result === 'Pending');
  const ret = bet.odds * bet.stake;
  const pnl = bet.result === 'Win' ? ret - bet.stake : bet.result === 'Loss' ? -bet.stake : null;
  const structured = bet.legs?.length > 0;
  const legs = structured ? bet.legs : legacyLegs(bet.selections).map(label => ({ label }));
  const tone = bet.result === 'Win' ? 'var(--win)' : bet.result === 'Loss' ? 'var(--loss)' : 'var(--pending)';
  const resultLabel = bet.result === 'Win' ? 'Won' : bet.result === 'Loss' ? 'Lost' : 'Pending';

  return (
    <li className="bet-card">
      <button className="bet-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="result-pill" style={{ color: tone, borderColor: tone }}>{resultLabel}</span>
            <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bet.description}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
            {niceDate(bet.date)}{bet.bookmaker ? ` · ${bet.bookmaker}` : ''}{bet.bookingCode ? ` · code ${bet.bookingCode}` : ''}
            {bet.result === 'Pending' && structured && <> · <span style={{ color: 'var(--soft-dim)' }}>{progressText(legs)}</span></>}
            {bet.autoSettled && <> · settled from results</>}
            {bet.placedOdds && bet.placedOdds !== bet.odds && <> · was {(+bet.placedOdds).toFixed(2)}×, void leg dropped</>}
          </div>
        </div>
        <div style={{ textAlign: 'right', flex: 'none' }}>
          <div className="num" style={{ fontSize: 17, fontWeight: 600, color: pnl == null ? 'var(--white)' : pnl >= 0 ? 'var(--win)' : 'var(--loss)' }}>
            {pnl == null ? money(ret) : `${pnl >= 0 ? '+' : '−'}${money(Math.abs(pnl))}`}
          </div>
          <div className="num" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{money(bet.stake)} at {(+bet.odds).toFixed(2)}×</div>
        </div>
        <span style={{ color: 'var(--muted)', display: 'flex', alignSelf: 'center' }}><IconChevron up={open} /></span>
      </button>

      {open && (
        <div className="bet-body">
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {legs.map((l, i) => {
              const s = structured ? (l.status || 'pending') : null;
              return (
                <li key={i} className="bet-leg">
                  {structured ? <LegMark s={s} /> : <span className="leg-mark" style={{ border: '2px solid #3A4248' }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{l.label}</div>
                    {l.home && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{l.home} v {l.away}{s && STATUS_UI[s]?.label ? <span style={{ color: STATUS_UI[s].color }}> · {STATUS_UI[s].label}</span> : null}</div>}
                  </div>
                  <div style={{ textAlign: 'right', flex: 'none' }}>
                    {l.odds > 0 && <div className="num" style={{ fontSize: 14, fontWeight: 600 }}>{l.estimated ? '≈' : ''}{(+l.odds).toFixed(2)}</div>}
                    {l.score && <div className="num" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>FT {l.score}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="bet-actions">
            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 8 }}>Result
              <select value={bet.result} onChange={e => onResult(bet, e.target.value)} className="form-input" style={{ width: 'auto', height: 36, padding: '0 10px', color: tone, fontWeight: 600 }}>
                <option value="Pending">Pending</option><option value="Win">Won</option><option value="Loss">Lost</option>
              </select>
            </label>
            <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
              <button className="btn-ghost" style={{ height: 36, fontSize: 13 }} onClick={onEdit}>Edit</button>
              <button className="btn-ghost" style={{ height: 36, fontSize: 13, color: 'var(--loss)' }} onClick={() => onDelete(bet)}>Remove</button>
            </div>
          </div>
          {!structured && <p className="hint" style={{ margin: '8px 0 0' }}>Logged by hand, so set the result yourself when it's done.</p>}
        </div>
      )}
    </li>
  );
}

// ── EditBet ────────────────────────────────────────────────────
function EditBet({ bet, onClose, onSave }) {
  const [f, setF] = useState({ description: bet.description || '', stake: String(bet.stake ?? ''), odds: String(bet.odds ?? ''), date: bet.date || localDate(), bookingCode: bet.bookingCode || '' });
  const [err, setErr] = useState('');
  const set = e => setF(x => ({ ...x, [e.target.name]: e.target.value }));
  useEffect(() => {
    const onKey = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const save = e => {
    e.preventDefault();
    const stake = parseFloat(f.stake), odds = parseFloat(f.odds);
    if (!f.description.trim()) return setErr('Give the bet a name.');
    if (!(stake > 0) || !(odds >= 1)) return setErr('Stake and odds must be numbers.');
    onSave({ description: f.description.trim(), stake, odds, date: f.date, bookingCode: f.bookingCode.trim() });
  };
  return (
    <>
      <div className="picker-backdrop" onClick={onClose} />
      <section className="picker" role="dialog" aria-modal="true" aria-label="Edit bet">
        <form onSubmit={save} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Edit bet</h2>
            <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><IconX /></button>
          </div>
          <div className="form-field"><label htmlFor="e-desc">Name</label><input id="e-desc" name="description" value={f.description} onChange={set} className="form-input" /></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <div className="form-field"><label htmlFor="e-stake">Stake (K)</label><input id="e-stake" name="stake" inputMode="decimal" value={f.stake} onChange={set} className="form-input" /></div>
            <div className="form-field"><label htmlFor="e-odds">Total odds</label><input id="e-odds" name="odds" inputMode="decimal" value={f.odds} onChange={set} className="form-input" /></div>
          </div>
          <div className="form-field"><label htmlFor="e-code">Booking code</label><input id="e-code" name="bookingCode" value={f.bookingCode} onChange={set} placeholder="From the betting site, optional" className="form-input" autoCapitalize="characters" /></div>
          <div className="form-field"><label htmlFor="e-date">Date</label><input id="e-date" name="date" type="date" value={f.date} onChange={set} className="form-input" /></div>
          <p className="hint" style={{ margin: 0 }}>Use the odds the betting site actually gave you, so your P&amp;L is right.</p>
          {err && <div role="alert" style={{ color: 'var(--loss)', fontSize: 13 }}>{err}</div>}
          <button type="submit" className="btn-accent">Save changes</button>
        </form>
      </section>
    </>
  );
}
