import { createContext, useContext, useReducer, useEffect } from 'react';
import { SEED_BETS } from '../utils/seedData';

const BetContext = createContext(null);

const STORAGE_KEY      = 'parlay-analyzer-bets';
const SEEDED_KEY       = 'parlay-analyzer-seeded';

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

function betReducer(state, action) {
  switch (action.type) {
    case 'ADD_BET':
      return [...state, { ...action.payload, id: Date.now().toString() }];
    case 'UPDATE_RESULT':
      return state.map(b => b.id === action.id ? { ...b, result: action.result } : b);
    case 'DELETE_BET':
      return state.filter(b => b.id !== action.id);
    default:
      return state;
  }
}

export function BetProvider({ children }) {
  const [bets, dispatch] = useReducer(betReducer, [], loadBets);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bets));
  }, [bets]);

  const addBet    = (bet)            => dispatch({ type: 'ADD_BET',     payload: bet });
  const updateRes = (id, result)     => dispatch({ type: 'UPDATE_RESULT', id, result });
  const deleteBet = (id)             => dispatch({ type: 'DELETE_BET',  id });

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
    <BetContext.Provider value={{ bets, stats, addBet, updateRes, deleteBet }}>
      {children}
    </BetContext.Provider>
  );
}

export const useBets = () => useContext(BetContext);
