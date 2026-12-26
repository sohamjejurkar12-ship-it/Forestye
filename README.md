# Forestye



# Forestye

**Probability-based stock forecasts that run entirely on your own computer.**


![Node](https://img.shields.io/badge/node-%3E%3D20.19-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tests](https://img.shields.io/badge/tests-101%20passing-brightgreen)


## Why Forestye

Most stock tools show a single predicted price. Prices are far too noisy for that to be honest. Forestye instead simulates thousands of possible futures from a stock's own history and shows you **how wide the range of outcomes is**, how likely a gain is, and how much you could lose on a bad run.

Then it checks itself. A one-click **Model check** replays the stock's history, forecasting each past date using only the data available *at that time*, and scores the forecasts against what really happened. If the method has not worked on a stock, the app says so.

Your data never leaves your machine. There is no server, no account and no network request.

## Features

- **Bring your own data.** Drag in CSV files from Yahoo Finance, NSE/BSE India, Investing.com, Nasdaq.com, Stooq or Google Sheets. Date and price columns, date formats, thousands separators and newest-first order are detected automatically. Bad files get a plain-language explanation.
- **Forecast fan.** Percentile bands (50% and 90% of simulated outcomes) drawn over the price chart for 1, 3, 6 or 12 months ahead.
- **Chance of gain and downside risk.** Probability the price is higher at the horizon, the average of the worst 5% of outcomes, and the chance of a 10% dip along the way.
- **Transparent signal.** Buy / Hold / Sell from four visible factors with visible weights. Hover or read any of them to see why.
- **Model check.** Walk-forward backtest on your own file: how often the real outcome landed inside the forecast range, whether the direction was right, and whether Buy windows actually beat Sell windows.
- **Compare.** Up to five stocks rebased to 100 on shared dates, a side-by-side scorecard, bear/base/bull scenarios and a correlation matrix.
- **Analyse.** Line or candlestick charts, 50/200-bar averages, volume, and a technical snapshot (volatility, drawdown, RSI, trend, return per unit of risk).
- **Private and offline.** Everything is computed in the browser and stored in `localStorage`. Fonts are bundled, so it works with no internet once installed.
- **Tests run before anything starts.** `npm run dev` and `npm run build` refuse to launch if the type check or the test suite fails.

## Quick start

You need [Node.js](https://nodejs.org) **20.19 or newer** (22 LTS recommended).

```bash
git clone https://github.com/<your-username>/forestye.git
cd forestye
npm install
npm run dev
```

The app opens at **http://localhost:5173**.

On every start, Forestye first type-checks the code and runs all 101 tests. Only if they pass does the server start. If something fails, it prints what broke and does not launch.

> **Windows tip:** run the commands from the folder that contains `package.json`. If you unzipped a download, that is often a folder *inside* the folder you see first.

To use a different port: `PORT=3000 npm run dev` (macOS/Linux) or `set PORT=3000 && npm run dev` (Windows cmd).

## Using it

1. **Get data.** Download historical prices as CSV, one file per stock. Two or more years of daily data works best.
   - Yahoo Finance: open a stock, choose *Historical Data*, download.
   - NSE India, BSE, Investing.com and Nasdaq.com exports also work.
2. **Add it.** Open the **Data** screen and drop the files in, or press **Try demo data**.
3. **Explore.** **Dashboard** lists every stock with its signal and chance of gain. **Analyse** shows one stock in depth. **Compare** lines several up.
4. **Test it.** In **Analyse**, open the **Model check** tab and press **Run model check**.

To update a stock, upload a newer file with the same ticker; it replaces the old data. Your files are saved in the browser, so they are still there after a refresh (use the same address each time).

**File requirements:** a Date column and a Close (or Price / Adj Close) column, at least 60 rows, and daily, weekly or monthly bars. Intraday data is not supported. When an "Adj Close" column exists it is used, so splits and dividends are handled.

The four files in [`public/sample-data/`](public/sample-data) are **synthetic**, generated for demonstration. They are not real stocks.

## How the forecast works

All the maths lives in [`src/lib`](src/lib) as small, pure, tested functions.

1. **Log returns** of the closing prices over the last three years.
2. **Volatility.** Today's level comes from an exponentially weighted average (RiskMetrics, λ = 0.94). It decays back toward the long-run level with a half-life of about one month.
3. **Drift.** Past average return is extremely noisy, so it is shrunk toward a modest long-run assumption (5% a year) with a Gaussian empirical-Bayes weight. More history and calmer stocks mean the past is trusted more. The exact weight is shown in the app.
4. **Monte Carlo.** 3,000 to 4,000 simulated price paths. The default draws shocks from the stock's own past moves, rescaled for the volatility of the day (*Filtered Historical Simulation*), which keeps fat tails. The alternative is a normal bell curve (geometric Brownian motion).
5. **Outputs.** Percentiles of the future price, chance of a gain, average of the worst 5% of paths (CVaR), chance of a 10% dip, and the fan drawn on the chart.
6. **Signal.** A weighted score from four factors, each in [−1, 1]:

   | Factor | Weight | What it measures |
   |---|---|---|
   | Forecast skew | 35% | How lopsided the simulated outcomes are |
   | Trend | 25% | Slope of the last ~6 months, in units of volatility |
   | Momentum | 25% | ~12-month return, skipping the latest month |
   | Stretch | 15% | Distance from the 50-bar average (pulls back when overextended) |

   Above **+0.20** is Buy, below **−0.20** is Sell. The weights are design choices, not fitted values.

Simulations are seeded, so the same data always produces the same answer.

## What it can and cannot do

Forestye estimates a **range of outcomes from price history alone**. It knows nothing about earnings, news, the economy or anything outside your file.

Measured on synthetic data (average of five stocks, 3-month horizon):

| Data | 90% range contained | 50% range contained | Middle forecast vs "no change" |
|---|---|---|---|
| Random walk (the model is exactly right) | 90–91% | 54–55% | no better (−1% to −3%) |
| Volatility clusters (more market-like) | 91% | 56–57% | no better (−1% to −2%) |

The ranges hold up. The middle forecast and the Buy/Hold/Sell label are summaries with **no demonstrated edge** on that data, which is what you would expect from price history alone. That is exactly why the Model check exists: it tells you, stock by stock, whether the signal has separated good periods from bad ones. On many stocks it will say it has not. Trust that over the label.

## Testing

Run everything with `npm run test:run`. 101 tests across 7 files:

| File | What it covers |
|---|---|
| `stats.test.ts` | Mean, variance, quantiles, RSI against a textbook example, regression, drawdown, normal CDF and inverse |
| `csv.test.ts` | Yahoo, NSE, Investing.com, semicolon and decimal-comma files; date formats; ordering; duplicates; bad rows; error messages |
| `forecast.test.ts` | Reproducibility, ordered percentiles, **Monte Carlo agrees with the closed-form lognormal formulas**, drift shrinkage, volatility behaviour |
| `backtest.test.ts` | **The model can never see the future**, and calibration on data where the right answer is known |
| `analysis.test.ts` | Signal arithmetic, buy/sell on clear trends, finite numbers everywhere |
| `pipeline.test.ts` | Every demo file end to end: import, forecast at all horizons, backtest |
| `ui.test.tsx` | Every screen renders with real data, uploads work (including a bad file), the Model check runs |

The "never sees the future" test was itself verified by deliberately introducing a look-ahead leak and confirming the test fails.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Type check + tests, then start the dev server |
| `npm run build` | Type check + tests, then build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Tests in watch mode |
| `npm run test:run` | Tests once |
| `npm run typecheck` | TypeScript only |
| `npm run preflight` | The pre-start check on its own |

## Tech stack

React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · Vitest 4 · Testing Library · jsdom. No backend, no charting library (charts are hand-built SVG), no runtime dependencies beyond React and the bundled fonts.

## Project structure

```
src/
  lib/            The engine: csv, stats, rng, forecast, analysis, backtest, store, format (+ tests)
  workspace/      Dashboard, Analyse, Compare and Data screens, charts, shared controls
  App.tsx         Landing page, sign-in and legal screens (design placeholders), routing
  ProductWorkspace.tsx   App shell
public/
  sample-data/    Four synthetic demo CSV files
scripts/
  preflight.mjs   The type-check + test gate used by dev and build
```

`/` opens the workspace; `/welcome` is the marketing landing page. The sign-in and legal pages are design placeholders and do not authenticate anything.

## Roadmap

These are plans, not features of the current release.

- **Trained models.** A Python backend that learns from a broad historical NSE dataset (gradient boosting, ridge and random-forest baselines) to predict 5-, 20- and 60-day excess returns over the Nifty 50, with time-ordered validation and probability calibration.
- **A strict acceptance gate.** A trained model replaces nothing until it beats the built-in statistical forecast out of sample, stays calibrated, holds up across market regimes, and still works after trading costs. If it cannot, the app keeps showing the statistical forecast.
- **Fundamentals, market regimes and news sentiment** as separate engines, each tested on its own before being combined.

A trained model is not automatically an accurate one. In financial markets, strong historical results regularly fail on live data, so the goal is demonstrated out-of-sample value, not a more sophisticated algorithm.

## Troubleshooting

- **"Forestye will NOT start."** Read the failure printed above that line. It means something in the code or the maths is wrong; do not skip it.
- **"Packages are not installed in this folder yet."** Run `npm install` in the folder that contains `package.json`.
- **Port 5173 already in use.** Stop the other program or use `PORT=3000 npm run dev`.
- **A file will not import.** The message says why. Common causes: no Date or Close column, fewer than 60 rows, or intraday data.
- **"Probable unadjusted split" warning.** Use the file's *Adj Close* column or download split-adjusted data.
- **`npm install` fails with `edgesOut`.** This is an npm bug triggered by Vitest 4.1. The project pins Vitest to 4.0.x; keep `package-lock.json` and use `npm ci`.

## Contributing

Contributions are welcome. A few ground rules keep the numbers trustworthy:

- Keep maths in `src/lib` as pure functions, and add or update a test with every change there.
- Forecasts are seeded and deterministic. Keep it that way so tests can be exact.
- Never let a forecast or signal use data after its own date. `backtest.test.ts` guards this.
- Run `npm run test:run` before opening a pull request.

## Disclaimer

Forestye is a research and education tool. It produces statistical estimates from historical prices and is **not investment advice**. Past performance, including anything shown by the Model check, does not guarantee future results. Do not make financial decisions based solely on its output.

<!-- TODO: add a LICENSE file and state the license here. -->
