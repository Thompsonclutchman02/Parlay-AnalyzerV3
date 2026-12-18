import { useState } from 'react';
import { useBets } from '../context/BetContext';

const localDate = () => new Date().toLocaleDateString('en-CA');

// ── Inline styles shared across the parse section ─────────────
const S = {
  parseBox: {
    marginBottom: '1.25rem', padding: '0.9rem 1rem',
    background: 'rgba(0,135,61,0.07)', border: '1px solid rgba(0,135,61,0.22)',
    borderRadius: 'var(--radius)',
  },
  modeBtn: (active) => ({
    flex: 1, padding: '0.4rem 0', fontSize: '0.78rem', fontWeight: 600,
    borderRadius: 6, cursor: 'pointer', border: '1px solid var(--border)',
    background: active ? 'rgba(34,197,94,0.15)' : 'transparent',
    color: active ? '#22c55e' : 'var(--muted)',
  }),
  hint: { fontSize: '0.73rem', color: 'var(--muted)', lineHeight: 1.5, marginBottom: '0.6rem' },
  status: (ok) => ({
    marginTop: '0.5rem', fontSize: '0.77rem', lineHeight: 1.45,
    color: ok ? 'var(--win)' : 'var(--loss)',
  }),
  legPreview: {
    marginTop: '0.65rem', padding: '0.55rem 0.75rem',
    background: 'rgba(0,0,0,0.2)', borderRadius: 6,
    fontSize: '0.74rem', color: 'var(--soft-dim)',
  },
};

export default function LogPage() {
  const { bets, stats, addBet, updateRes, deleteBet } = useBets();

  const blankForm = { description: '', selections: '', odds: '', stake: '', date: localDate() };
  const [form,   setForm]   = useState(blankForm);
  const [err,    setErr]    = useState('');
  const [filter, setFilter] = useState('All');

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
  }

  const filtered = bets.filter(b => filter === 'All' || b.result === filter).slice().reverse();
  const potentialReturn = form.odds && form.stake
    ? (parseFloat(form.odds) * parseFloat(form.stake)).toFixed(2) : null;

  return (
    <div>
      <div style={{ marginBottom: '1.75rem' }}>
        <h1 style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: '1.8rem', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>Bet Log</h1>
        <p style={{ color: 'var(--soft-dim)', fontSize: '0.875rem' }}>Track all your parlays, update results, and monitor your performance.</p>
      </div>

      {/* Quick stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem', marginBottom: '1.75rem' }}>
        <QuickStat label="Total Bets"   value={stats.total}          icon="🎯" />
        <QuickStat label="Wins"         value={stats.wins}           icon="✅" color="var(--win)" />
        <QuickStat label="Losses"       value={stats.losses}         icon="❌" color="var(--loss)" />
        <QuickStat label="Win Rate"     value={`${stats.winRate}%`}  icon="📈" color={parseFloat(stats.winRate) >= 50 ? 'var(--win)' : 'var(--loss)'} />
        <QuickStat label="Total Staked" value={`K${stats.staked}`}   icon="💰" />
        <QuickStat label="P&L"          value={`K${stats.profit}`}   icon="💵" color={parseFloat(stats.profit) >= 0 ? 'var(--win)' : 'var(--loss)'} />
        <QuickStat label="ROI"          value={`${stats.roi}%`}      icon="🔁" color={parseFloat(stats.roi) >= 0 ? 'var(--win)' : 'var(--loss)'} />
        <QuickStat label="Pending"      value={stats.pending}        icon="⏳" color="var(--pending)" />
      </div>

      <div className="log-grid">

        {/* ── Log form ────────────────────────────────────── */}
        <div className="card">
          <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '1rem', marginBottom: '1.25rem' }}>
            ➕ Log New Bet
          </div>

          {/* ── SportyBet import panel ───────────────────── */}
          <div style={S.parseBox}>

            {/* Header */}
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#22c55e', marginBottom: '0.6rem' }}>
              ⚡ Import from SportyBet
            </div>

            {/* Mode toggle */}
            <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.7rem' }}>
              <button style={S.modeBtn(mode === 'url')}  onClick={() => { setMode('url');  setStatus(null); }}>
                🔗 Share Link
              </button>
              <button style={S.modeBtn(mode === 'text')} onClick={() => { setMode('text'); setStatus(null); }}>
                📋 Paste Bet Text
              </button>
            </div>

            {/* ── URL mode ─────────────────────────────── */}
            {mode === 'url' && (
              <>
                <p style={S.hint}>
                  On SportyBet, open your bet → tap <strong>Share</strong> → copy the link and paste it here.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="url" value={urlInput}
                    onChange={e => { setUrlInput(e.target.value); setStatus(null); }}
                    onKeyDown={e => e.key === 'Enter' && parseUrl()}
                    placeholder="https://www.sportybet.com/?shareCode=…&c=zm"
                    className="form-input" style={{ flex: 1, fontSize: '0.78rem' }}
                  />
                  <button onClick={parseUrl} disabled={loading || !urlInput.trim()}
                    className="btn btn-primary"
                    style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', padding: '0 0.85rem' }}>
                    {loading ? '⏳' : '⚡ Parse'}
                  </button>
                </div>
              </>
            )}

            {/* ── Text mode ────────────────────────────── */}
            {mode === 'text' && (
              <>
                <p style={S.hint}>
                  <strong style={{ color: 'var(--soft-dim)' }}>3 steps:</strong><br />
                  1. Open the SportyBet share link in your browser<br />
                  2. Press <kbd style={{ background: 'var(--border)', padding: '0 4px', borderRadius: 3 }}>Ctrl+A</kbd> to select all, then <kbd style={{ background: 'var(--border)', padding: '0 4px', borderRadius: 3 }}>Ctrl+C</kbd> to copy<br />
                  3. Click below and press <kbd style={{ background: 'var(--border)', padding: '0 4px', borderRadius: 3 }}>Ctrl+V</kbd> to paste
                </p>
                <textarea
                  value={textInput}
                  onChange={e => { setTextInput(e.target.value); setStatus(null); }}
                  placeholder="Paste the full text from your SportyBet share page here…"
                  className="form-input"
                  rows={5}
                  style={{ resize: 'vertical', fontSize: '0.77rem', fontFamily: 'monospace', marginBottom: '0.5rem' }}
                />
                <button onClick={parseText} disabled={loading || !textInput.trim()}
                  className="btn btn-primary" style={{ width: '100%', fontSize: '0.8rem' }}>
                  {loading ? '⏳ Parsing…' : '📋 Parse Pasted Text'}
                </button>
              </>
            )}

            {/* Status feedback */}
            {status && (
              <div style={S.status(status.ok)}>
                {status.ok ? '✅' : '⚠️'} {status.message}
                {status.hint && (
                  <div style={{ color: 'var(--muted)', marginTop: '0.25rem', fontSize: '0.73rem' }}>
                    💡 {status.hint}
                  </div>
                )}
              </div>
            )}

            {/* Parsed selections preview */}
            {parsed?.rawSelections?.length > 0 && (
              <div style={S.legPreview}>
                <div style={{ fontWeight: 700, color: 'var(--teal)', marginBottom: '0.3rem' }}>
                  {parsed.rawSelections.length} leg{parsed.rawSelections.length !== 1 ? 's' : ''} detected — form filled below ↓
                </div>
                {parsed.rawSelections.map((s, i) => (
                  <div key={i} style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.15rem', alignItems: 'baseline' }}>
                    <span style={{ color: 'var(--muted)', minWidth: 16 }}>{i + 1}.</span>
                    {s.home && s.away && <span style={{ fontWeight: 600 }}>{s.home} vs {s.away}</span>}
                    {s.pick && <span style={{ color: 'var(--accent)' }}>→ {s.pick}</span>}
                    {s.market && <span style={{ color: 'var(--muted)', fontSize: '0.7rem' }}>({s.market})</span>}
                    {s.odds > 1 && <span style={{ color: 'var(--teal)', fontWeight: 700 }}>@{s.odds}</span>}
                  </div>
                ))}
                {parsed.result && parsed.result !== 'Pending' && (
                  <div style={{ marginTop: '0.4rem', fontWeight: 700,
                                color: parsed.result === 'Win' ? 'var(--win)' : 'var(--loss)' }}>
                    {parsed.result === 'Win' ? '✅' : '❌'} Result from SportyBet: {parsed.result}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Manual / review form ─────────────────────── */}
          <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="form-field">
              <label>Parlay Description *</label>
              <input name="description" value={form.description} onChange={handleChange}
                placeholder="e.g. Weekend 3-leg parlay" className="form-input" />
            </div>
            <div className="form-field">
              <label>Selections</label>
              <textarea name="selections" value={form.selections} onChange={handleChange}
                placeholder="Man City win | Arsenal DC | Over 1.5"
                className="form-input" rows={3} style={{ resize: 'vertical' }} />
              <div style={{ fontSize: '0.71rem', color: 'var(--muted)', marginTop: '0.2rem' }}>
                Separate each selection with | (pipe)
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-field">
                <label>Total Odds *</label>
                <input name="odds" type="number" step="0.01" min="1" value={form.odds}
                  onChange={handleChange} placeholder="e.g. 4.85" className="form-input" />
              </div>
              <div className="form-field">
                <label>Stake (K) *</label>
                <input name="stake" type="number" step="0.01" min="0.01" value={form.stake}
                  onChange={handleChange} placeholder="e.g. 250" className="form-input" />
              </div>
            </div>
            <div className="form-field">
              <label>Date</label>
              <input name="date" type="date" value={form.date} onChange={handleChange} className="form-input" />
            </div>

            {potentialReturn && (
              <div style={{ background: 'rgba(99,159,171,0.1)', border: '1px solid rgba(99,159,171,0.3)',
                            borderRadius: 'var(--radius)', padding: '0.65rem 0.9rem', fontSize: '0.85rem' }}>
                💰 Potential return: <strong style={{ color: 'var(--teal)' }}>K{potentialReturn}</strong>
                {' '}(profit:{' '}
                <strong style={{ color: 'var(--win)' }}>
                  K{(parseFloat(potentialReturn) - parseFloat(form.stake)).toFixed(2)}
                </strong>)
              </div>
            )}

            {err && <div style={{ color: 'var(--loss)', fontSize: '0.82rem' }}>⚠️ {err}</div>}

            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start', marginTop: '0.25rem' }}>
              📝 Add to Log
            </button>
          </form>
        </div>

        {/* ── Bet history ──────────────────────────────────── */}
        <div>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            {['All', 'Pending', 'Win', 'Loss'].map(f => (
              <button key={f} onClick={() => setFilter(f)} className="btn"
                style={{
                  background: filter === f
                    ? (f === 'Win' ? 'var(--win)' : f === 'Loss' ? 'var(--loss)' : f === 'Pending' ? 'var(--pending)' : 'var(--blue)')
                    : 'var(--bg-card)',
                  color: filter === f ? (f === 'Pending' ? '#000' : 'var(--white)') : 'var(--muted)',
                  border: '1px solid var(--border)', padding: '0.4rem 1rem', fontSize: '0.8rem',
                }}>
                {f}
              </button>
            ))}
            <span style={{ marginLeft: 'auto', color: 'var(--muted)', fontSize: '0.82rem', alignSelf: 'center' }}>
              {filtered.length} records
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '3rem', color: 'var(--muted)' }}>
              {bets.length === 0
                ? 'No bets logged yet. Import from SportyBet or add manually!'
                : `No ${filter.toLowerCase()} bets found.`}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {filtered.map(bet => <BetRow key={bet.id} bet={bet} onResult={updateRes} onDelete={deleteBet} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── LegLine: one leg of a logged ticket, with its settled result ──
const LEG_STATUS = {
  won:     { mark: '✓', color: 'var(--win)',     text: 'Won' },
  lost:    { mark: '✗', color: 'var(--loss)',    text: 'Lost' },
  void:    { mark: '–', color: 'var(--muted)',   text: 'Void (postponed or cancelled)' },
  manual:  { mark: '?', color: 'var(--pending)', text: 'Check this one yourself' },
  pending: { mark: '○', color: 'var(--muted)',   text: 'Not finished' },
};
function LegLine({ leg }) {
  const st = LEG_STATUS[leg.status] || LEG_STATUS.pending;
  return (
    <li style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: '0.78rem', color: 'var(--soft-dim)', minWidth: 0 }}>
      <span title={st.text} aria-label={st.text} style={{ color: st.color, fontWeight: 700, width: 12, flex: 'none' }}>{st.mark}</span>
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {leg.home} v {leg.away}: <strong style={{ fontWeight: 600, color: 'var(--white)' }}>{leg.label}</strong> @{(+leg.odds).toFixed(2)}
      </span>
      {leg.score && <span className="num" style={{ marginLeft: 'auto', flex: 'none', color: 'var(--muted)' }}>{leg.score}</span>}
    </li>
  );
}

// ── BetRow ─────────────────────────────────────────────────────
function BetRow({ bet, onResult, onDelete }) {
  const resultColor = bet.result === 'Win' ? 'var(--win)' : bet.result === 'Loss' ? 'var(--loss)' : 'var(--pending)';
  const ret = (bet.odds * bet.stake).toFixed(2);
  const pnl = bet.result === 'Win'  ? (bet.odds * bet.stake - bet.stake).toFixed(2)
            : bet.result === 'Loss' ? (-bet.stake).toFixed(2) : '—';

  return (
    <div className="card-sm animate-in" style={{ borderLeft: `3px solid ${resultColor}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.25rem',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {bet.description}
          </div>
          {bet.legs?.length > 0 ? (
            <ul style={{ listStyle: 'none', margin: '0 0 0.4rem', padding: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {bet.legs.map((l, i) => <LegLine key={i} leg={l} />)}
            </ul>
          ) : bet.selections && (
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: '0.35rem', lineHeight: 1.5 }}>
              {bet.selections.split('|').map((s, i) => (
                <span key={i} style={{ display: 'inline-block', background: 'var(--bg-input)',
                                       borderRadius: 4, padding: '0.1rem 0.4rem', margin: '0.1rem',
                                       color: 'var(--soft-dim)' }}>
                  {s.trim()}
                </span>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: '1rem', fontSize: '0.78rem', color: 'var(--muted)', flexWrap: 'wrap' }}>
            <span>📅 {bet.date}</span>
            <span>📊 {bet.odds}x{bet.placedOdds && bet.placedOdds !== bet.odds ? ` (was ${bet.placedOdds}x, void leg dropped)` : ''}</span>
            {bet.autoSettled && <span title="Settled from the ESPN full-time score">⚡ Auto-settled</span>}
            <span>💵 K{bet.stake}</span>
            <span>💰 Return: <strong style={{ color: 'var(--teal)' }}>K{ret}</strong></span>
            {bet.result !== 'Pending' && (
              <span>P&L:{' '}
                <strong style={{ color: parseFloat(pnl) >= 0 ? 'var(--win)' : 'var(--loss)' }}>
                  {parseFloat(pnl) >= 0 ? '+' : ''}K{pnl}
                </strong>
              </span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', alignItems: 'flex-end', flexShrink: 0 }}>
          <select value={bet.result} onChange={e => onResult(bet.id, e.target.value)}
            className="form-input"
            style={{ width: 'auto', minWidth: 110, padding: '0.35rem 0.65rem', fontSize: '0.82rem',
              color: bet.result === 'Win' ? 'var(--win)' : bet.result === 'Loss' ? 'var(--loss)' : 'var(--pending)',
              fontWeight: 600 }}>
            {['Pending', 'Win', 'Loss'].map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          <button className="btn btn-danger" style={{ fontSize: '0.72rem', padding: '0.25rem 0.65rem' }}
            onClick={() => onDelete(bet.id)}>
            🗑 Remove
          </button>
        </div>
      </div>
    </div>
  );
}

// ── QuickStat ──────────────────────────────────────────────────
function QuickStat({ label, value, icon, color }) {
  return (
    <div className="card-sm" style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '1.2rem', marginBottom: '0.25rem' }}>{icon}</div>
      <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '1.15rem', color: color || 'var(--white)' }}>
        {value}
      </div>
      <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: '0.2rem' }}>{label}</div>
    </div>
  );
}
