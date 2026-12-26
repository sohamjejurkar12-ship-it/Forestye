/**
 * Walk-forward backtest of the forecast on the user's own data.
 *
 * At each historical "origin" the model sees ONLY prices up to that bar, forecasts the next
 * `horizon` bars, and is then scored against what actually happened. Origins overlap, so the
 * numbers are indicative rather than exact statistical tests.
 */
import { computeSignal, type SignalLabel } from './analysis';
import { forecast, type Method } from './forecast';

export interface BacktestOptions {
  horizon: number;
  periodsPerYear: number;
  method?: Method;
  paths?: number;
  seed?: number;
  minTrain?: number;
  maxOrigins?: number;
}

export interface BucketStats { n: number; avgReturn: number; hitRate: number }

export interface BacktestPoint {
  /** Index of the last bar the model was allowed to see. */
  index: number;
  q05: number; q25: number; q50: number; q75: number; q95: number;
  probUp: number;
  score: number;
  /** What actually happened over the next `horizon` bars. */
  realised: number;
}

export interface BacktestResult {
  ok: boolean;
  reason?: string;
  origins: number;
  horizon: number;
  /** Share of outcomes that landed inside the 90% / 50% forecast range. */
  coverage90: number;
  coverage50: number;
  /** How often the sign of the median forecast matched the realised direction. */
  directionHit: number;
  /** Share of all windows that went up (the "always say up" baseline). */
  baseUpRate: number;
  /** 1 - (model error / naive error) for the median forecast; positive means better than "no change". */
  skill: number;
  signals: Record<SignalLabel, BucketStats>;
  points: BacktestPoint[];
}

const empty = (reason: string, horizon: number): BacktestResult => ({
  ok: false, reason, origins: 0, horizon, coverage90: NaN, coverage50: NaN, directionHit: NaN, baseUpRate: NaN, skill: NaN,
  signals: { buy: { n: 0, avgReturn: NaN, hitRate: NaN }, hold: { n: 0, avgReturn: NaN, hitRate: NaN }, sell: { n: 0, avgReturn: NaN, hitRate: NaN } },
  points: [],
});

export function backtest(close: ArrayLike<number>, o: BacktestOptions): BacktestResult {
  const n = close.length;
  const H = Math.max(1, Math.round(o.horizon));
  const ppy = o.periodsPerYear;
  const minTrain = o.minTrain ?? Math.max(120, Math.min(ppy, Math.round(n * 0.4)));
  const span = n - 1 - H - minTrain;
  if (span < 10) return empty(`Not enough history. Need at least ${minTrain + H + 10} bars for a ${H}-bar check; this file has ${n}.`, H);

  const maxOrigins = o.maxOrigins ?? 120;
  const stride = Math.max(1, Math.round(H / 4), Math.ceil(span / maxOrigins));
  const arr = Array.from(close);

  let in90 = 0, in50 = 0, dirHit = 0, up = 0, count = 0, errModel = 0, errNaive = 0;
  const bucket = { buy: [] as number[], hold: [] as number[], sell: [] as number[] };
  const points: BacktestPoint[] = [];

  for (let t = minTrain; t + H <= n - 1; t += stride) {
    const train = arr.slice(0, t + 1); // nothing after bar t is visible to the model
    const fc = forecast(train, { horizon: H, periodsPerYear: ppy, method: o.method, paths: o.paths ?? 600, seed: o.seed });
    const realised = arr[t + H] / arr[t] - 1;
    const { ret } = fc.terminal;
    if (realised >= ret.q05 && realised <= ret.q95) in90++;
    if (realised >= ret.q25 && realised <= ret.q75) in50++;
    if (Math.sign(ret.q50) === Math.sign(realised) || (ret.q50 === 0 && realised === 0)) dirHit++;
    if (realised > 0) up++;
    errModel += Math.abs(realised - ret.q50);
    errNaive += Math.abs(realised);
    const sig = computeSignal(train, ppy, fc);
    bucket[sig.label].push(realised);
    points.push({ index: t, q05: ret.q05, q25: ret.q25, q50: ret.q50, q75: ret.q75, q95: ret.q95, probUp: fc.terminal.probUp, score: sig.score, realised });
    count++;
  }
  const stat = (a: number[]): BucketStats => ({
    n: a.length,
    avgReturn: a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN,
    hitRate: a.length ? a.filter((x) => x > 0).length / a.length : NaN,
  });
  return {
    ok: true, origins: count, horizon: H,
    coverage90: in90 / count, coverage50: in50 / count, directionHit: dirHit / count, baseUpRate: up / count,
    skill: errNaive > 0 ? 1 - errModel / errNaive : NaN,
    signals: { buy: stat(bucket.buy), hold: stat(bucket.hold), sell: stat(bucket.sell) },
    points,
  };
}

/** Plain-language read-out of a backtest for the UI. */
export function describeBacktest(bt: BacktestResult): { calibration: 'good' | 'overconfident' | 'wide' | 'unknown'; headline: string } {
  if (!bt.ok) return { calibration: 'unknown', headline: bt.reason ?? 'No result.' };
  const c = Math.round(bt.coverage90 * 100);
  if (bt.origins < 20) return { calibration: 'unknown', headline: `Only ${bt.origins} test windows, so treat this as a rough guide. ${c}% of outcomes fell inside the 90% range.` };
  if (bt.coverage90 < 0.82) return { calibration: 'overconfident', headline: `Over-confident on this stock: only ${c}% of real outcomes fell inside the 90% range. Treat the ranges as too narrow.` };
  if (bt.coverage90 > 0.97) return { calibration: 'wide', headline: `Cautious on this stock: ${c}% of real outcomes fell inside the 90% range, so the ranges were wider than needed.` };
  return { calibration: 'good', headline: `Well calibrated on this stock: ${c}% of real outcomes fell inside the 90% range.` };
}

/** Did Buy windows beat Sell windows on this stock? Needs a few of each to say anything. */
export function describeSignal(bt: BacktestResult): { edge: 'positive' | 'none' | 'unknown'; headline: string } {
  const { buy, sell } = bt.signals;
  if (!bt.ok || buy.n < 8 || sell.n < 8) {
    return { edge: 'unknown', headline: 'Too few Buy and Sell windows in this history to judge the signal.' };
  }
  const spread = buy.avgReturn - sell.avgReturn;
  const f = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
  return spread > 0.01
    ? { edge: 'positive', headline: `On this stock, Buy windows later averaged ${f(buy.avgReturn)} and Sell windows ${f(sell.avgReturn)}. Past results do not guarantee future ones.` }
    : { edge: 'none', headline: `On this stock, Buy windows later averaged ${f(buy.avgReturn)} and Sell windows ${f(sell.avgReturn)}. The signal has not separated winners from losers here, so lean on the ranges instead.` };
}
