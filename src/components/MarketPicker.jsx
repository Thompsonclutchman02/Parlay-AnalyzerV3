import { useEffect, useRef } from 'react';
import { allMarkets, MARKET_GROUPS, isValue } from '../utils/markets';
import { IconX, IconPlus, IconCheck } from './Icons';

const chanceColor = c => (c >= 70 ? 'var(--accent)' : c >= 50 ? 'var(--warn)' : 'var(--loss)');

// Every market for one match, with the model's chance of landing.
export default function MarketPicker({ match, isPicked, onToggle, onClose, editing, swaps = [], onSwap }) {
  const panel = useRef(null);
  const markets = allMarkets(match);
  const suggested = match.recs?.[0]?.type;

  useEffect(() => {
    const onKey = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector('button')?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [onClose]);

  return (
    <>
      <div className="picker-backdrop" onClick={onClose} />
      <section ref={panel} className="picker" role="dialog" aria-modal="true" aria-label={`All picks for ${match.home} v ${match.away}`}>
        <header style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'18px 18px 12px' }}>
          <div style={{ flex:1, minWidth:0 }}>
            <h2 style={{ margin:0, fontSize:18, fontWeight:700, letterSpacing:'-0.02em' }}>{match.home} <span style={{ color:'var(--muted)', fontWeight:400 }}>v</span> {match.away}</h2>
            <p style={{ margin:'4px 0 0', fontSize:13, lineHeight:'18px', color:'var(--muted)' }}>
              {editing ? 'Pick a different market for this match, or swap the match below. ' : ''}Chance = how often our model expects this pick to land.
              {match.isLive && <span style={{ color:'var(--warn)' }}> Chances are pre-match and don't account for the live score.</span>}
            </p>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><IconX /></button>
        </header>

        <div style={{ overflowY:'auto', padding:'0 12px 18px' }}>
          {markets.length === 0 && (
            <p style={{ padding:'24px 8px', textAlign:'center', color:'var(--muted)', fontSize:14 }}>Not enough data from ESPN to price this match yet.</p>
          )}
          {MARKET_GROUPS.map(g => {
            const rows = markets.filter(m => m.group === g);
            if (!rows.length) return null;
            return (
              <section key={g} style={{ marginTop:8 }}>
                <h3 style={{ margin:0, padding:'10px 6px 6px', fontSize:12, fontWeight:600, color:'var(--muted)' }}>{g}</h3>
                <ul style={{ listStyle:'none', margin:0, padding:0, display:'flex', flexDirection:'column', gap:6 }}>
                  {rows.map(mk => {
                    const on = isPicked(match.id, mk.type);
                    return (
                      <li key={mk.type}>
                        <button className={`mk-row${on ? ' on' : ''}`} onClick={() => onToggle(match, mk)} aria-pressed={on}>
                          <div style={{ flex:1, minWidth:0, textAlign:'left' }}>
                            <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                              <span style={{ fontSize:15, fontWeight:600 }}>{mk.label}</span>
                              {mk.type === suggested && <span className="mk-tag">Suggested</span>}
                              {isValue(mk) && <span className="mk-tag value">Good value</span>}
                            </div>
                            <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:7 }}>
                              <span className="bar" style={{ maxWidth:120 }}><i style={{ width:`${mk.confidence}%`, background:chanceColor(mk.confidence) }} /></span>
                              <span className="num" style={{ fontSize:13, color:'var(--white)' }}>{mk.confidence}% chance</span>
                            </div>
                            <div style={{ fontSize:11, color:'var(--muted)', marginTop:4 }}>{mk.basis}{mk.estimated ? ' · price estimated' : ''}</div>
                          </div>
                          <div style={{ textAlign:'right', flex:'none' }}>
                            <div className="num" style={{ fontSize:17, fontWeight:600 }} title={mk.estimated ? 'Model estimate. Check the real price on SportyBet.' : undefined}>{mk.estimated ? '≈' : ''}{mk.odds.toFixed(2)}</div>
                            <div className="mk-add">{on ? <><IconCheck size={12} /> Added</> : <><IconPlus size={12} /> Add</>}</div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {editing && swaps.length > 0 && (
            <section style={{ marginTop:16 }}>
              <h3 style={{ margin:0, padding:'10px 6px 6px', fontSize:12, fontWeight:600, color:'var(--muted)' }}>Or swap this match for another</h3>
              <ul style={{ listStyle:'none', margin:0, padding:0, display:'flex', flexDirection:'column', gap:6 }}>
                {swaps.map(({ match: m, pick }) => (
                  <li key={m.id}>
                    <button className="mk-row" onClick={() => onSwap(m, pick)}>
                      <div style={{ flex:1, minWidth:0, textAlign:'left' }}>
                        <div style={{ fontSize:12, color:'var(--muted)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{m.home} v {m.away}</div>
                        <div style={{ fontSize:15, fontWeight:600, marginTop:2 }}>{pick.label}</div>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:7 }}>
                          <span className="bar" style={{ maxWidth:120 }}><i style={{ width:`${pick.confidence}%`, background:chanceColor(pick.confidence) }} /></span>
                          <span className="num" style={{ fontSize:13 }}>{pick.confidence}% chance</span>
                        </div>
                      </div>
                      <div style={{ textAlign:'right', flex:'none' }}>
                        <div className="num" style={{ fontSize:17, fontWeight:600 }}>{pick.estimated ? '≈' : ''}{(+pick.odds).toFixed(2)}</div>
                        <div className="mk-add">Swap in</div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p style={{ margin:'14px 6px 0', fontSize:12, lineHeight:'17px', color:'var(--muted)' }}>
            {editing ? 'Your other picks stay as they are. ' : "One pick per match: adding another market here replaces this match's current pick. "}Good value marks a bookmaker price that pays more than its chance suggests.
          </p>
        </div>
      </section>
    </>
  );
}
