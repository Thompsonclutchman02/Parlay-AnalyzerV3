# ⚽ Parlay Analyzer

A full-stack football parlay analysis tool that pulls live match data from ESPN, generates smart parlay suggestions using a geometric-mean targeting engine, and lets you log your bets directly from a SportyBet share link.

---

## Features

### Match Analysis
- Fetches live, scheduled, and completed fixtures across 14 leagues via the ESPN API
- Displays last-5 form with detailed match history, season W/D/L records, goals scored/conceded averages, and current streak for each team
- Shows head-to-head history, league standings, and key match events (goals, cards) for live and completed games
- DraftKings moneyline odds converted to decimal with implied win probabilities
- Auto-refreshes every 60 seconds when live matches are detected

### Parlay Engine
- Generates 5 parlay profiles on every fetch: Safe 5-Leg, Goals & DC, Balanced 5-Leg, Value 4-Leg, and All-Markets
- Uses geometric-mean targeting — each profile calculates the exact per-leg odds needed so the combined product reliably lands in the 4.0–9.0x range
- Supported markets: Home Win, Away Win, Double Chance (1X / X2), Over 1.5, Over 2.5
- Click any leg in the Parlays tab to jump directly to that match's statistics panel

### Parlay Builder & SportyBet Integration
- Add individual picks or load a full parlay into the builder with one click
- ZMW stake calculator shows potential return and profit in real time
- "Use This Parlay → Place on SportyBet" opens a reference modal with each leg's match, pick, market name, and odds formatted for easy placement
- One-click button opens SportyBet Zambia in a new tab; copy-to-clipboard for sharing

### Bet Log
- Import bets directly from a SportyBet share link — paste the link for automatic fetching, or paste the ticket text for guaranteed parsing
- Parses all leg details (teams, pick, market, odds), total odds, stake, date, and Win/Loss result from the ticket
- Manual entry fallback for any bet not on SportyBet
- Tracks total bets, wins, losses, win rate, total staked, P&L, ROI, and pending count
- Filter by All / Pending / Win / Loss

---

## Supported Leagues

| League | Flag |
|---|---|
| Premier League | 🏴󠁧󠁢󠁥󠁮󠁧󠁿 |
| Championship | 🏴󠁧󠁢󠁥󠁮󠁧󠁿 |
| Champions League | 🇪🇺 |
| Europa League | 🇪🇺 |
| Conference League | 🇪🇺 |
| La Liga | 🇪🇸 |
| Bundesliga | 🇩🇪 |
| Ligue 1 | 🇫🇷 |
| Serie A | 🇮🇹 |
| Eredivisie | 🇳🇱 |
| Primeira Liga | 🇵🇹 |
| Scottish Premiership | 🏴󠁧󠁢󠁳󠁣󠁴󠁿 |
| Belgian Pro League | 🇧🇪 |
| Süper Lig | 🇹🇷 |

---

## Tech Stack

**Frontend**
- React 18 (Vite)
- Inline styles with a dark theme CSS variable system
- No UI framework dependencies

**Backend**
- Node.js + Express (`server.cjs`)
- ESPN public soccer API for all match data
- In-memory cache for scoreboard and summary responses
- SportyBet share-link parser (REST API strategies + HTML fallback)
- SportyBet ticket text parser (regex-based, format-confirmed)

---

## Project Structure

```
├── src/
│   ├── pages/
│   │   ├── AnalyzerPage.jsx   # Match browser, parlay cards, bet builder
│   │   └── LogPage.jsx        # Bet log, SportyBet import, stats
│   ├── utils/
│   │   └── parlayLogic.js     # Parlay generation engine
│   └── context/
│       └── BetContext.jsx     # Bet log state and persistence
├── server.cjs                 # Express API server
└── vite.config.js
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- npm

### Installation

```bash
git clone https://github.com/your-username/parlay-analyzer.git
cd parlay-analyzer
npm install
```

### Running

Start the backend server:
```bash
node server.cjs
```

In a separate terminal, start the frontend:
```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173)

The backend runs on port `3001`. The Vite dev server proxies `/api` requests automatically — make sure your `vite.config.js` includes:

```js
server: {
  proxy: {
    '/api': 'http://localhost:3001'
  }
}
```

---

## How It Works

### Data Pipeline
1. **Scoreboard fetch** — ESPN scoreboard API returns all fixtures for the requested date range across each league, including team IDs, W/D/L records, and current form
2. **Summary fetch** — ESPN summary API per event returns last-5 form details, full match stats (possession, shots, corners, etc.), DraftKings odds, H2H, and standings
3. **Parlay generation** — runs client-side via `parlayLogic.js` after the fetch completes; normalises the ESPN data shape and scores each eligible bet option before building profiles

### Parlay Targeting Math
The engine calculates the geometric mean target per leg for each profile. For example, a 5-leg parlay targeting 4.0–5.5x requires each leg to average `4.75^(1/5) = 1.366`. The candidate pool is sorted by closeness to that number rather than raw probability, which is what guarantees the combined product lands in-window on the first attempt.

### SportyBet Ticket Parser
The text parser is built around the exact format SportyBet renders on their share pages:
- Standalone leg number (`1`, `2` …)
- Date + Game ID on one line (`11/04 18:30Game ID: 18987`)
- Home and away teams on separate lines
- `Pick` and `Market` as label lines followed by their values
- Header block with `Total Stake`, `Total Odds`, `Booking Code`

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/matches` | Fetch fixtures and stats for a date range |
| GET | `/api/health` | Server health check |
| POST | `/api/cache/clear` | Clear scoreboard and summary cache |
| GET | `/api/sportybet/parse` | Parse a SportyBet share link |
| POST | `/api/sportybet/parse-text` | Parse pasted SportyBet ticket text |
| GET | `/api/debug/scoreboard/:slug` | Raw ESPN scoreboard response |
| GET | `/api/debug/summary/:slug/:eventId` | Raw ESPN summary response |

---

## Notes

- All data is sourced from ESPN's public API — no API key required
- Odds data comes from DraftKings via ESPN's summary endpoint and may not be available for all fixtures
- The SportyBet share-link auto-fetch may fail if SportyBet requires authentication server-side; use the text-paste mode as a reliable alternative
- This project is for personal use and research purposes

---

## License

MIT
