# forestye-local

Forestye running on a local computer: React 19 + Vite 8 + Tailwind CSS v4 + TypeScript. You upload stock price CSVs and it forecasts ranges, runs a signal, and tests itself on your data. Everything runs in the browser; nothing is sent anywhere.

## Rules for anyone (human or AI) changing this project

- **Tests come first.** `npm run dev` and `npm run build` run `scripts/preflight.mjs` (type check, then the full test suite) and refuse to start if either fails. Do not bypass it. Add or update a test with every change to `src/lib`.
- Keep all maths in `src/lib` as pure functions. UI files in `src/workspace` only call them.
- Forecasts are seeded and deterministic. Keep it that way so tests stay exact.
- Never let a forecast or signal see data after its own date (`src/lib/backtest.ts` has a test that guards this).
- Use double quotes for strings containing apostrophes. Export components as default exports where the existing code does.
- Global element styles go inside `@layer base` in `src/index.css`.

## Map

- `src/lib/csv.ts` CSV importer (Yahoo, NSE/BSE, Investing.com, Nasdaq, Stooq, plain Date/Close)
- `src/lib/stats.ts`, `rng.ts` statistics and seeded random numbers
- `src/lib/forecast.ts` Monte Carlo forecast (EWMA vol, shrunk drift, filtered historical simulation)
- `src/lib/analysis.ts` returns, risk, technicals and the four-factor signal
- `src/lib/backtest.ts` walk-forward self-test and plain-language read-outs
- `src/lib/store.tsx` app state, local persistence, import actions
- `src/workspace/*` Dashboard, Analyse, Compare, Data screens and charts
- `src/App.tsx` landing, sign-in mock, legal pages and routing (`/` opens the workspace; `/welcome` is the landing page)
- `public/sample-data/` four synthetic demo files (not real stocks)
