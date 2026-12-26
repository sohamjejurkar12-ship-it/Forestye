/**
 * Probabilistic price forecast.
 *
 * Model (all steps are standard, documented methods):
 *  1. Work with log returns r_t = ln(P_t / P_{t-1}) over a trailing window.
 *  2. Volatility: RiskMetrics EWMA (lambda 0.94) gives today's vol; it decays back to the
 *     long-run sample vol with a half-life of about one month (GARCH-style mean reversion).
 *  3. Drift: the historical mean is very noisy, so it is shrunk toward a modest prior with a
 *     Gaussian empirical-Bayes weight  kappa = tau^2 / (tau^2 + SE^2),  SE = sigma / sqrt(years).
 *  4. Simulation: Monte Carlo paths of cumulative log return. Shocks are either
 *       "fhs"  Filtered Historical Simulation: resampled, vol-standardised real returns (fat tails), or
 *       "gbm"  standard normal shocks (geometric Brownian motion).
 *  5. Output: percentiles of the terminal price, P(gain), CVaR, P(10% drawdown) and a fan of
 *     percentile paths for charting.
 *
 * This estimates a *distribution* of outcomes. It does not know about earnings, news or the economy.
 */
import { makeGaussian, mulberry32 } from './rng';
import { ewmaVariance, logReturns, mean, quantileSorted, std } from './stats';

export type Method = 'fhs' | 'gbm';
export type VolMode = 'mean-reverting' | 'constant';

export const MIN_RETURNS = 40;

export interface ForecastOptions {
  /** Number of bars ahead. */
  horizon: number;
  paths?: number;
  seed?: number;
  method?: Method;
  /** Trailing number of returns to learn from. Default: three years of bars. */
  lookback?: number;
  periodsPerYear?: number;
  ewmaLambda?: number;
  volMode?: VolMode;
  /** Bars for volatility to revert halfway to its long-run level. */
  volHalfLife?: number;
  priorDriftAnnual?: number;
  priorDriftStdAnnual?: number;
  collectFan?: boolean;
}

export type Levels = { q05: number; q10: number; q25: number; q50: number; q75: number; q90: number; q95: number };

export interface ForecastResult {
  horizon: number;
  method: Method;
  paths: number;
  lastPrice: number;
  model: {
    observations: number;
    muHistAnnual: number;
    muUsedAnnual: number;
    kappa: number;
    sigmaLongAnnual: number;
    sigmaNowAnnual: number;
    /** Analytic mean and sd of the terminal log return under the normal approximation. */
    terminalMean: number;
    terminalSd: number;
  };
  terminal: {
    probUp: number;
    expectedReturn: number;
    /** Percentiles of simple return over the horizon (0.05 = +5%). */
    ret: Levels;
    /** Percentiles of the price at the horizon. */
    price: Levels;
    /** Average return in the worst 5% of paths (negative number). */
    cvar5: number;
    /** Chance the price falls 10% below today at some point before the horizon ends. */
    probDrawdown10: number;
  };
  fan?: { steps: number[]; q05: number[]; q25: number[]; q50: number[]; q75: number[]; q95: number[] };
}

const LEVELS: Array<[keyof Levels, number]> = [
  ['q05', 0.05], ['q10', 0.1], ['q25', 0.25], ['q50', 0.5], ['q75', 0.75], ['q90', 0.9], ['q95', 0.95],
];

export function forecast(close: ArrayLike<number>, options: ForecastOptions): ForecastResult {
  const ppy = options.periodsPerYear ?? 252;
  const H = Math.max(1, Math.round(options.horizon));
  const N = options.paths ?? 4000;
  const method: Method = options.method ?? 'fhs';
  const lambda = options.ewmaLambda ?? 0.94;
  const volMode = options.volMode ?? 'mean-reverting';
  const halfLife = options.volHalfLife ?? Math.max(2, Math.round(ppy / 12));
  const priorMu = options.priorDriftAnnual ?? 0.05;
  const priorSd = options.priorDriftStdAnnual ?? 0.1;
  const lookback = options.lookback ?? Math.round(3 * ppy);

  for (let i = 0; i < close.length; i++) {
    if (!(close[i] > 0) || !Number.isFinite(close[i])) throw new Error('Prices must be positive numbers.');
  }
  const r = logReturns(close).slice(-lookback);
  const n = r.length;
  if (n < MIN_RETURNS) throw new Error(`At least ${MIN_RETURNS} price changes are needed to forecast (got ${n}).`);
  const last = close[close.length - 1];

  // Volatility
  const muHist = mean(r);
  const sigmaLong = std(r);
  const ew = ewmaVariance(r, lambda);
  const sigmaNow = Math.sqrt(ew.next);
  const rho = Math.pow(0.5, 1 / halfLife);
  const sigmaAt = (h: number) =>
    volMode === 'constant' ? sigmaLong : Math.sqrt(sigmaLong ** 2 + (ew.next - sigmaLong ** 2) * Math.pow(rho, h - 1));

  // Drift shrinkage (annual units)
  const years = n / ppy;
  const se2 = (sigmaLong * Math.sqrt(ppy)) ** 2 / years;
  const tau2 = priorSd ** 2;
  const kappa = tau2 / (tau2 + se2);
  const muUsedAnnual = kappa * muHist * ppy + (1 - kappa) * priorMu;
  const m = muUsedAnnual / ppy;

  // Shock pool (Filtered Historical Simulation)
  let pool: Float64Array | null = null;
  if (method === 'fhs') {
    const warm = Math.min(20, n - 10);
    const eps: number[] = [];
    for (let i = warm; i < n; i++) eps.push((r[i] - muHist) / Math.sqrt(ew.oneStep[i]));
    const me = mean(eps);
    const se = std(eps);
    pool = Float64Array.from(eps, (e) => (e - me) / (se > 0 ? se : 1));
  }

  const rng = mulberry32(options.seed ?? 20240601);
  const gauss = makeGaussian(rng);
  const cum = new Float64Array(N);
  const minCum = new Float64Array(N);
  const tmp = new Float64Array(N);
  const fan = options.collectFan ? { steps: [] as number[], q05: [] as number[], q25: [] as number[], q50: [] as number[], q75: [] as number[], q95: [] as number[] } : undefined;
  let varSum = 0;

  for (let h = 1; h <= H; h++) {
    const sig = sigmaAt(h);
    varSum += sig * sig;
    for (let p = 0; p < N; p++) {
      const z = pool ? pool[(rng() * pool.length) | 0] : gauss();
      const v = (cum[p] += m + sig * z);
      if (v < minCum[p]) minCum[p] = v;
    }
    if (fan) {
      tmp.set(cum);
      tmp.sort();
      fan.steps.push(h);
      fan.q05.push(last * Math.exp(quantileSorted(tmp, 0.05)));
      fan.q25.push(last * Math.exp(quantileSorted(tmp, 0.25)));
      fan.q50.push(last * Math.exp(quantileSorted(tmp, 0.5)));
      fan.q75.push(last * Math.exp(quantileSorted(tmp, 0.75)));
      fan.q95.push(last * Math.exp(quantileSorted(tmp, 0.95)));
    }
  }

  tmp.set(cum);
  tmp.sort();
  const ret = {} as Levels;
  const price = {} as Levels;
  for (const [k, q] of LEVELS) {
    const lq = quantileSorted(tmp, q);
    ret[k] = Math.exp(lq) - 1;
    price[k] = last * Math.exp(lq);
  }
  let up = 0;
  let sumRet = 0;
  let dd = 0;
  const floor = Math.log(0.9);
  for (let p = 0; p < N; p++) {
    if (cum[p] > 0) up++;
    sumRet += Math.exp(cum[p]) - 1;
    if (minCum[p] <= floor) dd++;
  }
  const tail = Math.max(1, Math.floor(0.05 * N));
  let tailSum = 0;
  for (let i = 0; i < tail; i++) tailSum += Math.exp(tmp[i]) - 1;

  return {
    horizon: H,
    method,
    paths: N,
    lastPrice: last,
    model: {
      observations: n,
      muHistAnnual: muHist * ppy,
      muUsedAnnual,
      kappa,
      sigmaLongAnnual: sigmaLong * Math.sqrt(ppy),
      sigmaNowAnnual: sigmaNow * Math.sqrt(ppy),
      terminalMean: m * H,
      terminalSd: Math.sqrt(varSum),
    },
    terminal: { probUp: up / N, expectedReturn: sumRet / N, ret, price, cvar5: tailSum / tail, probDrawdown10: dd / N },
    fan,
  };
}
