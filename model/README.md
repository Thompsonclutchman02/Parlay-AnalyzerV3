# Match prediction model

The model behind the app's own chances: the markets bookmakers don't quote
(Over 1.5, double chance, team goals, both teams to score), and the "model vs
bookmaker" line on each pick. It also produces the app's **Track record**.

## Data

`fetch.mjs` downloads every finished match in the 14 competitions the app
covers, 2021 to today, from ESPN's public API. One request returns a whole
calendar year of one competition (`scoreboard?dates=YYYY&limit=1000`).
About 25,600 matches end up in `data/results.json`. Only matches that ended
in normal time are kept, because extra time changes the score bookmakers settle on.

## Features

`server/model/engine.cjs` replays every result in kick-off order. Before each
match it records that match's features, and only then applies the result, so
no feature ever contains the result it is used to predict.

| Feature | Meaning |
|---|---|
| `eloDiff` | Home rating minus away rating, in hundreds. Elo with K = 20 and a goal-difference multiplier. All 14 competitions share one scale: European cup games are where ratings move between leagues. |
| `eloGap` | Absolute value of `eloDiff`. Lets the draw chance peak when the teams are level. |
| `homeGF`, `homeGA`, `awayGF`, `awayGA` | Exponentially weighted goals scored and conceded per game (α = 0.08, roughly the last 12 games). |
| `leagueGoals` | The competition's recent goals per game. Bundesliga matches run higher than Serie A ones. |
| `uefa` | 1 for Champions League, Europa League and Conference League games. |

## Models

The features are standardised, then fed to three models (`train.mjs`, plain
JavaScript with no ML library, so the server can run it as is):

- **1X2**: multinomial logistic regression (softmax). Fitted by gradient descent with Adam and L2 = 0.001.
- **Home goals** and **away goals**: two Poisson regressions with a log link. Fitted by Newton–Raphson.

Every goals market comes from the two expected-goals numbers λ<sub>home</sub> and λ<sub>away</sub>,
treating the two scores as independent Poisson variables: Over 1.5/2.5/3.5,
both teams to score, and team totals.

## Evaluation

Football results arrive in time order, so the data is split by date instead of shuffled:

| Window | Use |
|---|---|
| 2021 | Burn-in: ratings settle, not used for fitting |
| 2022-01 → 2025-06 | Training |
| 2025-26 season | Validation: chooses K and α from a 4 × 3 grid |
| 2022-01 → 2026-06 | Final fit with the chosen settings |
| **2026-07 → today** | **Test: never seen while fitting** |

Test results (1,922 matches, Jul–Dec 2026), lower log loss is better:

| | Model | Baseline (training base rates) |
|---|---|---|
| 1X2 log loss | **0.971** | 1.063 |
| 1X2 accuracy | 53.0% | 44.5% (always "home") |
| Over 2.5 log loss | **0.666** | 0.682 |

Against **DraftKings' closing prices** on the same period (1,749 matches with prices):

| | Model | Bookmaker |
|---|---|---|
| 1X2 log loss | 0.970 | **0.953** |
| Over 2.5 log loss | 0.690 | **0.681** |

The bookmaker is sharper, which is expected: its prices include team news,
injuries and market money. So the app **uses bookmaker prices wherever they
exist** and the model fills the gaps. It does beat the last-5 scoring formula
it replaced on the goals markets: Over 1.5 log loss 0.495 vs 0.502, and Over 2.5
0.666 vs 0.675.

Backing every outcome the model rated 5+ points above the bookmaker
(1,238 bets) won 38.5% of the time against 47.0% predicted, a return of −5.9%.
Disagreeing with the bookmaker is not an edge yet.

## Track record

`track.mjs` takes every test-period match, rebuilds the picks the app would
have shown before kick-off (with the same `server/picks.cjs` rules the live API
uses), settles them, and writes `public/data/track-record.json`, which the
Track record page reads. Closing prices are cached in `data/odds.json`.

## Commands

```bash
npm run model:fetch     # all results 2021 → today
npm run model:train     # tune, fit, evaluate, write server/model/model.json (~3–4 min)
npm run model:track     # rebuild the track record
npm run model:refresh   # weekly: new results → ratings → track record (no refit)
```

`.github/workflows/refresh-model.yml` runs `model:refresh` every Monday and
Thursday and commits the result, which redeploys the app. The weights stay fixed
between refits, so the test period stays honest. Refit once a season (each
summer) by moving `TEST_START` in `train.mjs` forward a year and running
`npm run model:train`.

## Ideas to try next

- Dixon–Coles adjustment for low scores (0–0, 1–1 are more common than independent Poisson says)
- Rest days and travel for European weeks
- Learn how much to trust the model vs the bookmaker (stacking) on a held-out season
