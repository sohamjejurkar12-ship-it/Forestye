# Forestye — private local research prototype

Forestye is a local equity-research prototype with two calculation paths:

- **Statistical workspace:** browser-side price-history analysis, Monte Carlo forecast ranges and historical model checks.
- **ML Lab:** a local Python backend that trains NSE-focused 5-, 20- and 60-trading-day return models, downside classifiers and a market-regime clustering model using uploaded historical panel data.

The ML backend binds to `127.0.0.1:8765`. Uploaded panel data and fitted model artifacts are stored under `backend/` on this computer. No live NSE feed, cloud model, brokerage connection or licensed market-data provider is included.

## Start it

You need Node.js 20.19+ and Python 3.11+.

### Terminal 1 — install and start the Python ML backend (once per setup)

```powershell
.\scripts\setup-ml-backend.ps1
.\scripts\start-ml-backend.ps1
```

Leave the backend terminal running. Health check: http://127.0.0.1:8765/api/health

### Terminal 2 — start the React frontend

```powershell
npm install
npm run dev
```

Open http://localhost:5173 and select **ML Lab**, or go directly to http://localhost:5173/app/ml-lab.

The frontend's `npm run dev` command runs the existing TypeScript and UI/math test preflight before starting. If npm dependency installation fails, check the Node.js version and retry `npm install` from the project root.

For complete Windows steps and CSV schema, read [LOCAL_ML_QUICKSTART.md](LOCAL_ML_QUICKSTART.md). For architecture and next milestones, read [ML_DEVELOPMENT_PLAN.md](ML_DEVELOPMENT_PLAN.md).

`npm run dev` **runs the tests first**. It type-checks the code and runs the full test suite (101 tests: the maths, the CSV importer, the forecast, the backtest and every screen). Only if all of them pass does the app start and open at http://localhost:5173. If anything fails, it prints what broke and does not start. `npm run build` is gated the same way.

Other commands: `npm test` (watch mode while editing), `npm run test:run` (once), `npm run typecheck`, `npm run build`, `npm run preview`.
To use another port: `PORT=3000 npm run dev` (macOS/Linux) or `set PORT=3000 && npm run dev` (Windows cmd).

## Use the ML Lab

1. Start the Python backend and frontend using the commands above.
2. Open **ML Lab** from the workspace navigation.
3. Click **Load synthetic sample** to verify the pipeline. This dataset is generated synthetic data, not actual NSE observations.
4. Click **Train all models**. Forestye compares Ridge, Extra Trees and HistGradientBoosting for 5-, 20- and 60-day forward returns, selects by validation MAE, then reports held-out test metrics.
5. Select a ticker and generate a prediction. Review the forecast, validation-residual interval, raw direction/downside classifier outputs and market-regime cluster.
6. Replace the synthetic data with your own multi-stock NSE panel CSV when ready.

CSV minimum: `date,ticker,close`. Recommended: `open,high,low,volume,sector`. Optional fundamentals: `available_date,revenue,ebit,net_income,total_debt,cash,shares_outstanding,eps,book_value,operating_cash_flow,capex,equity,interest_expense`. Include a `NIFTY50` benchmark row where possible. Use one row per ticker per trading date and only point-in-time fundamentals that were publicly available on that date.

## ML model scope and limitations

The ML prototype engineers technical, market and optional fundamental features; trains separate supervised models at all three horizons; evaluates them chronologically with forward-label boundary purging; trains raw direction and severe-downside classifiers; estimates residual-based forecast ranges; and clusters market regimes. The classifier probabilities are **not calibrated**. The residual interval is not guaranteed to achieve its nominal coverage. The regime percentages are similarity weights, not posterior probabilities.

The first release does not provide a dedicated trained fundamental-quality or valuation model, full point-in-time corporate-action database, delisted-security coverage, nested purged cross-validation, calibrated probabilities, realistic portfolio execution simulation or live data. These remain planned engineering work. A trained model is not proof of predictive skill. Treat outputs as experimental research estimates, not investment advice.

## Use it

1. Download historical prices as CSV, one file per stock. Two or more years of daily data works best.
   - Yahoo Finance: open the stock, Historical Data, Download
   - NSE India / BSE, Investing.com, Nasdaq.com, Stooq, Google Sheets exports also work
   - Any CSV with a Date column and a Close (or Price) column works
2. Open **Data** and drop the files in (or press **Try demo data**).
3. **Dashboard** shows every stock with its signal and chance of gain. **Analyse** shows one stock in detail. **Compare** lines them up.
4. In Analyse, open the **Model check** tab and press **Run model check** to see how the method performed on that stock's own history.

Upload a newer file for the same stock to update it (same ticker replaces the old data). Your files are saved in this browser, so they are still there after a refresh. Use the same browser address each time (port 5173).

The files in `public/sample-data/` are **synthetic**, generated for demonstration. They are not real stocks.

## How the prediction works

All maths is in `src/lib` as small pure functions.

1. **Log returns** of your closing prices over the last three years.
2. **Volatility**: today's level comes from an exponentially weighted average (RiskMetrics, lambda 0.94). It decays back toward the long-run level with a half-life of about one month.
3. **Drift**: past average return is very noisy, so it is shrunk toward a modest long-run assumption (5% a year) using a Gaussian empirical-Bayes weight. The more history and the calmer the stock, the more the past is trusted. The Model inputs panel shows the exact weight.
4. **Monte Carlo**: 3,000 to 4,000 simulated price paths. The default draws shocks from your stock's own past moves, rescaled for the volatility of the day (Filtered Historical Simulation), which keeps fat tails. The alternative is a normal bell curve (geometric Brownian motion).
5. **Output**: percentiles of the future price, chance of a gain, average of the worst 5% of paths, chance of a 10% dip along the way, and the fan drawn on the chart.
6. **Signal**: a transparent score from four factors (forecast skew 35%, trend 25%, 12-month momentum 25%, stretch from the 50-bar average 15%). Above +0.20 is Buy, below -0.20 is Sell. The weights are design choices, not fitted values.

Simulations are seeded, so the same data always gives the same answer.

### What it can and cannot do

It estimates a **range of outcomes from price history alone**. It does not know about earnings, news, the economy or anything outside your file. Not investment advice.

Measured on synthetic data, averaged over five stocks, 3-month horizon:

| Data | 90% range contained | 50% range contained | Middle forecast vs "no change" |
|---|---|---|---|
| Random walk (model is exactly true) | 90 to 91% | 54 to 55% | no better (-1% to -3%) |
| Volatility clusters (more market-like) | 91% | 56 to 57% | no better (-1% to -2%) |

Read that as: **the ranges are the dependable part**. The middle forecast and the Buy/Hold/Sell label are summaries with no proven edge. The Model check tab tells you, stock by stock, whether the signal has actually separated good periods from bad ones. On many stocks it will say it has not. Trust that over the label.

## What the tests cover

| File | What it checks |
|---|---|
| `stats.test.ts` | mean, variance, quantiles, RSI against a textbook example, regression, drawdown, normal CDF and inverse |
| `csv.test.ts` | Yahoo, NSE, Investing.com, semicolon and decimal-comma files, mixed date formats, newest-first order, duplicates, bad rows, clear error messages |
| `forecast.test.ts` | reproducibility, ordered percentiles, **Monte Carlo agrees with the closed-form lognormal formulas**, drift shrinkage, volatility behaviour |
| `backtest.test.ts` | **the model can never see the future** (verified by deliberately introducing a leak and confirming the test fails), calibration on data where the right answer is known |
| `analysis.test.ts` | signal arithmetic, buy/sell on clear trends, finite numbers everywhere, period returns |
| `pipeline.test.ts` | every demo file end to end: import, forecast at all horizons, backtest |
| `ui.test.tsx` | every screen renders with real data, uploads work (including a bad file), the Model check runs |

## Project layout

```
src/lib/          csv, stats, rng, forecast, analysis, backtest, store, format (+ tests)
src/workspace/    Dashboard, AnalysisView, CompareView, DataView, PriceChart, controls, ui
src/App.tsx       landing page, legal pages, routing (/ opens the workspace, /welcome is the landing page)
public/sample-data/   four synthetic demo CSVs
scripts/preflight.mjs the type-check + test gate used by dev and build
```

## Troubleshooting

- **"Forestye will NOT start"**: read the failure printed above that line. Do not skip it; it means something in the code or the maths is wrong.
- **Port 5173 already in use**: stop the other program, or use `PORT=3000 npm run dev`.
- **A file will not import**: the message says why. Most often there is no Date or Close column, fewer than 60 rows, or the file is intraday data (use daily, weekly or monthly bars).
- **"Probable unadjusted split" warning**: use the file's "Adj Close" column or download split-adjusted data.
- **npm fails with `edgesOut`**: this is an npm bug triggered by Vitest 4.1. The project pins Vitest to 4.0.x to avoid it; keep `package-lock.json` and use `npm ci`.
