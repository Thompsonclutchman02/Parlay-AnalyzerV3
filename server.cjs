// Local development server. On Vercel the same app runs from api/index.js.
const app  = require('./server/app.cjs');
const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(`
⚽ Parlay Analyzer API → http://localhost:${PORT}
   Scoreboard debug: /api/debug/scoreboard/eng.1
   Summary debug:    /api/debug/summary/eng.1/{eventId}
  `);
});
