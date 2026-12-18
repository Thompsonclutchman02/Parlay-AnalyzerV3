# ⚽ Parlay Analyzer

A full-stack football parlay analysis tool that pulls live match data from ESPN, generates smart parlay suggestions using a geometric-mean targeting engine, and lets you log your bets directly from a SportyBet share link.

---

## Features

### Match Analysis
- Fetches live, scheduled, and completed fixtures across 14 leagues via the ESPN API
- Displays last-5 form with detailed match history, season W/D/L records, goals scored/conceded averages, and current streak for each team
- Shows head-to-head history, league standings, and key match events (goals, cards) for live and completed games
- DraftKings moneyline odds converted to decimal, with the bookmaker margin removed so 1X2 probabilities add up to 100%
- A trained prediction model (Elo ratings + recent scoring → logistic and Poisson regressions) prices the markets bookmakers don't quote and shows where it disagrees with them. Details and test results: [model/README.md](model/README.md)
- Prices that come from the model rather than a bookmaker are shown with a **≈** so you know to check them on SportyBet
- Matches with no odds and no form data produce **no picks** (they are never filled in with placeholder numbers)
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

### Track Record
- Every finished match since the model's training cut-off, with the picks the app would have shown before kick-off, settled against the real result
- Said vs won by confidence level, by market, week by week, and model vs bookmaker
- Your own tickets: win rate, P&L, return, and how your legs did against the chance the app gave them
- Rebuilt twice a week by a GitHub Action (`.github/workflows/refresh-model.yml`)

### Bet Log
- Tickets logged from the slip **settle themselves** after full time from ESPN's score (90 minutes; postponed matches void the leg)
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
- React 19 (Vite)
- Inline styles with a dark theme CSS variable system
- No UI framework dependencies

**Backend**
- Node.js + Express app in `server/app.cjs`
- Runs locally via `server.cjs`, and on Vercel as a serverless function (`api/index.js`)
- ESPN public soccer API for all match data
- In-memory cache with expiry (scoreboards 60 s, summaries 10 min) plus a 60 s CDN cache on `/api/matches`
- SportyBet share-link parser (REST API strategies + HTML fallback)
- SportyBet ticket text parser (regex-based, format-confirmed)

---

## Project Structure

```
├── src/
│   ├── pages/
│   │   ├── AnalyzerPage.jsx   # Match browser, parlay cards, bet builder
│   │   ├── LogPage.jsx        # Bet log, SportyBet import, stats
│   │   └── TrackRecordPage.jsx# The app's and your own track record
│   ├── utils/
│   │   └── parlayLogic.js     # Parlay generation engine
│   └── context/
│       └── BetContext.jsx     # Bet log state and persistence
├── server/app.cjs             # Express API (all routes)
├── server/picks.cjs           # Prices, picks and settlement (shared with the backtest)
├── server/model/              # Model engine + trained weights and ratings (model.json)
├── model/                     # Fetch, train and backtest scripts, data, write-up
├── public/data/               # track-record.json (built by model/track.mjs)
├── server.cjs                 # Local dev entry: listens on :3001
├── api/index.js               # Vercel serverless entry
├── vercel.json                # Build, API rewrite, SPA fallback
└── vite.config.js
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- npm

### Installation

```bash
git clone https://github.com/Thompsonclutchman02/Parlay-AnalyzerV3.git
cd Parlay-AnalyzerV3
npm install
```

### Running

```bash
npm start
```

This runs the API on port `3001` and the Vite dev server together. Open [http://localhost:5173](http://localhost:5173); Vite proxies `/api` to the API.

### Deploying

The repo deploys to Vercel as is: Vite builds the frontend into `dist/`, and every `/api/*` request is routed to `api/index.js`, which serves the same Express app. Any other path falls back to `index.html` so links like `/log` work on refresh. No environment variables are needed.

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
| GET | `/api/matches` | Fetch fixtures and stats for a date range (max 7 days) |
| GET | `/api/health` | Server health check |
| POST | `/api/cache/clear` | Clear scoreboard and summary cache |
| POST | `/api/settle` | Settle logged legs `{ legs: [{ eventId, type }] }` from ESPN final scores |
| GET | `/api/model` | Model status: training cut-off, ratings date, test metrics |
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
