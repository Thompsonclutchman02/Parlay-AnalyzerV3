import { createContext, useContext, useReducer, useEffect, useRef } from 'react';
import { SEED_BETS } from '../utils/seedData';

const BetContext = createContext(null);

const STORAGE_KEY      = 'parlay-analyzer-bets';
const SEEDED_KEY       = 'parlay-analyzer-seeded';
const SETTLE_EVERY_MS  = 5 * 60 * 1000;
const SETTLE_BATCH     = 60;              // server limit per request

function loadBets() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
    // First-ever load: inject demo data
    if (!localStorage.getItem(SEEDED_KEY)) {
      localStorage.setItem(SEEDED_KEY, '1');
      return SEED_BETS;
    }
    return [];
  } catch {
    return [];
  }
}

// Ticket result from its legs: any lost leg loses it; once every leg is
// won or void it wins, paying the product of the won legs' odds
// (bookmakers drop a void leg from the ticket). All void → stays Pending.
function resultFromLegs(legs) {
  if (legs.some(l => l.status === 'lost')) return { result: 'Loss' };
  if (legs.every(l => l.status === 'won' || l.status === 'void')) {
    const won = legs.filter(l => l.status === 'won');
    if (!won.length) return null;
    return { result: 'Win', odds: +won.reduce((a, l) => a * (+l.odds || 1), 1).toFixed(2) };
  }
  return null;
}

function betReducer(state, action) {
  switch (action.type) {
    case 'ADD_BET':
      return [...state, { ...action.payload, id: Date.now().toString() }];
    case 'UPDATE_RESULT':
      // A result set by hand is final: auto-settle leaves this ticket alone
      return state.map(b => b.id === action.id ? { ...b, result: action.result, manual: true } : b);
    case 'DELETE_BET':
      return state.filter(b => b.id !== action.id);
    case 'UPDATE_BET':
      return state.map(b => b.id === action.id ? { ...b, ...action.patch } : b);
    case 'RESTORE_BET': {
      if (state.some(b => b.id === action.bet.id)) return state;
      const next = state.slice();
      next.splice(Math.min(action.index, next.length), 0, action.bet);
      return next;
    }
    case 'SETTLE': {
      const byLeg = action.results;   // `${eventId}:${type}` → result
      return state.map(b => {
        if (b.result !== 'Pending' || b.manual || !b.legs?.length) return b;
        let changed = false;
        const legs = b.legs.map(l => {
          const r = byLeg[`${l.eventId}:${l.type}`];
          if (!r || (r.status === l.status && r.score === l.score)) return l;
          changed = true;
          return { ...l, status: r.status, score: r.score ?? l.score ?? null };
        });
        if (!changed) return b;
        const settled = resultFromLegs(legs);
        return settled
          ? { ...b, legs, result: settled.result, odds: settled.odds ?? b.odds,
              placedOdds: b.placedOdds ?? b.odds, autoSettled: true, settledAt: new Date().toISOString() }
          : { ...b, legs };
      });
    }
    default:
      return state;
  }
}

export function BetProvider({ children }) {
  const [bets, dispatch] = useReducer(betReducer, [], loadBets);
  const betsRef = useRef(bets);
  betsRef.current = bets;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bets));
  }, [bets]);

  // ── Auto-settle ────────────────────────────────────────────
  // Pending tickets logged from the slip carry each leg's ESPN event
  // id. Ask the server for any leg whose match has kicked off.
  useEffect(() => {
    let stopped = false;
    async function settle() {
      const now = Date.now();
      const legs = [];
      for (const b of betsRef.current) {
        if (b.result !== 'Pending' || b.manual || !b.legs?.length) continue;
        for (const l of b.legs) {
          if (l.status && l.status !== 'pending') continue;
          if (l.date && l.date > new Date(now).toLocaleDateString('en-CA')) continue;   // not played yet
          legs.push({ eventId: l.eventId, type: l.type });
        }
      }
      const unique = [...new Map(legs.map(l => [`${l.eventId}:${l.type}`, l])).values()];
      for (let i = 0; i < unique.length && !stopped; i += SETTLE_BATCH) {
        try {
          const r = await fetch('/api/settle', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ legs: unique.slice(i, i + SETTLE_BATCH) }),
          });
          if (!r.ok) return;
          const { results } = await r.json();
          const map = {};
          for (const res of results || []) if (res.status !== 'pending') map[`${res.eventId}:${res.type}`] = res;
          if (Object.keys(map).length && !stopped) dispatch({ type: 'SETTLE', results: map });
        } catch { return; /* offline: try again next round */ }
      }
    }
    settle();
    const id = setInterval(settle, SETTLE_EVERY_MS);
    return () => { stopped = true; clearInterval(id); };
  }, []);

  const addBet    = (bet)            => dispatch({ type: 'ADD_BET',     payload: bet });
  const updateRes = (id, result)     => dispatch({ type: 'UPDATE_RESULT', id, result });
  const deleteBet = (id)             => dispatch({ type: 'DELETE_BET',  id });
  const updateBet = (id, patch)      => dispatch({ type: 'UPDATE_BET', id, patch });
  const restoreBet = (bet, index)    => dispatch({ type: 'RESTORE_BET', bet, index });

  // Derived stats
  const stats = (() => {
    const settled = bets.filter(b => b.result !== 'Pending');
    const wins    = settled.filter(b => b.result === 'Win');
    const losses  = settled.filter(b => b.result === 'Loss');
    const staked  = bets.reduce((s, b) => s + Number(b.stake || 0), 0);
    const returns = wins.reduce((s, b) => s + Number(b.stake || 0) * Number(b.odds || 1), 0);
    const profit  = returns - wins.reduce((s, b) => s + Number(b.stake || 0), 0)
                  - losses.reduce((s, b) => s + Number(b.stake || 0), 0);
    const roi     = staked > 0 ? ((profit / staked) * 100).toFixed(1) : '0.0';
    return {
      total:   bets.length,
      wins:    wins.length,
      losses:  losses.length,
      pending: bets.filter(b => b.result === 'Pending').length,
      winRate: settled.length > 0 ? ((wins.length / settled.length) * 100).toFixed(1) : '0.0',
      staked:  staked.toFixed(2),
      profit:  profit.toFixed(2),
      roi,
      history: bets.slice().reverse(),
    };
  })();

  return (
    <BetContext.Provider value={{ bets, stats, addBet, updateRes, deleteBet, updateBet, restoreBet }}>
      {children}
    </BetContext.Provider>
  );
}

export const useBets = () => useContext(BetContext);
