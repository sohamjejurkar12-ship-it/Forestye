/** Turns a price series into everything the screens show: returns, risk, technicals, forecast, signal. */
import type { PriceSeries } from './csv';
import { forecast, type ForecastResult, type Method } from './forecast';
import { drawdowns, lastSma, linearRegression, logReturns, macd, quantile, rsi, std } from './stats';

const DAY = 86_400_000;

export type SignalLabel = 'buy' | 'hold' | 'sell';

export interface Factor {
  id: 'forecast' | 'trend' | 'momentum' | 'stretch';
  name: string;
  /** Raw factor in [-1, 1]. */
  value: number;
  weight: number;
  /** weight * value. These sum to the score. */
  contribution: number;
  detail: string;
}

export interface Signal {
  label: SignalLabel;
  /** Weighted score in [-1, 1]. */
  score: number;
  factors: Factor[];
}

export interface AnalysisSettings {
  horizonMonths: number;
  method: Method;
  paths?: number;
  seed?: number;
  collectFan?: boolean;
}

export interface Analysis {
  ticker: string;
  asOf: number;
  last: number;
  prev: number;
  change: number;
  changePct: number;
  horizonMonths: number;
  horizonBars: number;
  periods: Array<{ label: string; value: number | null }>;
  risk: { annVol: number; ewmaAnnVol: number; maxDrawdown: number; currentDrawdown: number; var95: number; sharpe: number; cagr: number };
  tech: { sma50: number; sma200: number; rsi14: number; macd: number; macdSignal: number; macdHist: number; trendSlopeAnnual: number; trendR2: number };
  forecast: ForecastResult;
  signal: Signal;
}

export const BUY_THRESHOLD = 0.2;
export const WEIGHTS = { forecast: 0.35, trend: 0.25, momentum: 0.25, stretch: 0.15 } as const;

export const horizonToBars = (months: number, ppy: number) => Math.max(1, Math.round((months / 12) * ppy));

const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;
const clamp = (x: number) => Math.max(-1, Math.min(1, x));

/**
 * Transparent four-factor score. The weights are design choices, not fitted values.
 * Use the backtest to see whether the signal has been useful for a given stock.
 */
export function computeSignal(close: ArrayLike<number>, ppy: number, fc: ForecastResult): Signal {
  const n = close.length;
  const arr = Array.from(close);
  const lr = logReturns(arr);

  // 1. Forecast: how lopsided is the simulated distribution?
  const fForecast = Math.tanh(6 * (fc.terminal.probUp - 0.5));

  // 2. Trend: slope of ln(price) over ~6 months, measured in units of annual volatility.
  const W = Math.min(n, Math.max(20, Math.round(0.5 * ppy)));
  const win = arr.slice(-W).map(Math.log);
  const reg = linearRegression(win.map((_, i) => i), win);
  const sigW = std(lr.slice(-(W - 1))) * Math.sqrt(ppy);
  const slopeAnn = reg.slope * ppy;
  const fTrend = sigW > 0 ? Math.tanh(slopeAnn / sigW) : 0;

  // 3. Momentum: ~12-month return skipping the latest month, in units of its own volatility.
  const L = Math.min(n - 1, ppy);
  const skip = Math.max(1, Math.round(ppy / 12));
  let fMom = 0;
  let momDetail = 'Not enough history for 12-month momentum';
  if (L - skip >= 10) {
    const mom = Math.log(arr[n - 1 - skip] / arr[n - 1 - L]);
    const sd = std(lr.slice(n - 1 - L, n - 1 - skip));
    if (sd > 0) {
      const z = mom / (sd * Math.sqrt(L - skip));
      fMom = Math.tanh(z / 1.5);
      momDetail = `${pct(Math.exp(mom) - 1, 1)} over the earlier part of the last year`;
    }
  }

  // 4. Stretch: far above the 50-bar average tends to pull back, far below tends to bounce.
  const S = Math.min(50, n);
  const ma = lastSma(arr, S);
  const sdBar = std(lr.slice(-S));
  const zStretch = sdBar > 0 ? Math.log(arr[n - 1] / ma) / (sdBar * Math.sqrt(S)) : 0;
  const fStretch = -Math.tanh(zStretch / 2);

  const mk = (id: Factor['id'], name: string, value: number, detail: string): Factor => ({ id, name, value, weight: WEIGHTS[id], contribution: WEIGHTS[id] * value, detail });
  const factors = [
    mk('forecast', 'Forecast skew', fForecast, `${pct(fc.terminal.probUp)} of simulated paths end higher`),
    mk('trend', 'Trend', fTrend, `${pct(slopeAnn, 0)} a year fitted over ${W} bars`),
    mk('momentum', 'Momentum', fMom, momDetail),
    mk('stretch', 'Stretch vs 50-bar average', fStretch, `${pct(Math.exp(Math.log(arr[n - 1] / ma)) - 1, 1)} from the average`),
  ];
  const score = clamp(factors.reduce((s, f) => s + f.contribution, 0));
  return { label: score > BUY_THRESHOLD ? 'buy' : score < -BUY_THRESHOLD ? 'sell' : 'hold', score, factors };
}

/** Index of the last bar dated on or before `t`, or -1. */
export function indexAtOrBefore(dates: number[], t: number): number {
  let lo = 0;
  let hi = dates.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

function periodReturn(s: PriceSeries, targetDate: number): number | null {
  const i = indexAtOrBefore(s.dates, targetDate);
  if (i < 0) return null;
  return s.close[s.close.length - 1] / s.close[i] - 1;
}

export function analyse(series: PriceSeries, settings: AnalysisSettings): Analysis {
  const { close, dates, periodsPerYear: ppy } = series;
  const n = close.length;
  const bars = horizonToBars(settings.horizonMonths, ppy);
  const fc = forecast(close, { horizon: bars, periodsPerYear: ppy, method: settings.method, paths: settings.paths ?? 3000, seed: settings.seed, collectFan: settings.collectFan });
  const signal = computeSignal(close, ppy, fc);

  const lastDate = dates[n - 1];
  const lastYear = new Date(lastDate).getUTCFullYear();
  const periods: Analysis['periods'] = [
    ['1W', 7], ['1M', 30], ['3M', 91], ['6M', 182],
  ].map(([label, d]) => ({ label: label as string, value: periodReturn(series, lastDate - (d as number) * DAY) }));
  periods.push({ label: 'YTD', value: periodReturn(series, Date.UTC(lastYear - 1, 11, 31)) });
  periods.push({ label: '1Y', value: periodReturn(series, lastDate - 365 * DAY) });

  const lr = logReturns(close);
  const annVol = std(lr) * Math.sqrt(ppy);
  const dd = drawdowns(close);
  const years = (n - 1) / ppy;
  const meanLog = lr.reduce((a, b) => a + b, 0) / lr.length;
  const m = macd(close);
  const tw = Math.min(n, Math.round(0.5 * ppy));
  const tl = close.slice(-tw).map(Math.log);
  const treg = linearRegression(tl.map((_, i) => i), tl);

  return {
    ticker: series.ticker,
    asOf: lastDate,
    last: close[n - 1],
    prev: close[n - 2],
    change: close[n - 1] - close[n - 2],
    changePct: close[n - 1] / close[n - 2] - 1,
    horizonMonths: settings.horizonMonths,
    horizonBars: bars,
    periods,
    risk: {
      annVol,
      ewmaAnnVol: fc.model.sigmaNowAnnual,
      maxDrawdown: dd.max,
      currentDrawdown: dd.current,
      var95: -quantile(lr.map((x) => Math.exp(x) - 1), 0.05),
      sharpe: annVol > 0 ? (meanLog * ppy) / annVol : NaN,
      cagr: years > 0 ? Math.pow(close[n - 1] / close[0], 1 / years) - 1 : NaN,
    },
    tech: {
      sma50: lastSma(close, 50),
      sma200: lastSma(close, 200),
      rsi14: rsi(close, 14),
      macd: m.macd,
      macdSignal: m.signal,
      macdHist: m.hist,
      trendSlopeAnnual: treg.slope * ppy,
      trendR2: treg.r2,
    },
    forecast: fc,
    signal,
  };
}
