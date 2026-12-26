/** Small, dependency-free statistics toolkit used by the forecasting engine. */

export const sum = (a: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
};

export const mean = (a: ArrayLike<number>): number => (a.length ? sum(a) / a.length : NaN);

/** Sample variance (n - 1 denominator). */
export function variance(a: ArrayLike<number>): number {
  const n = a.length;
  if (n < 2) return NaN;
  const m = mean(a);
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (a[i] - m) * (a[i] - m);
  return ss / (n - 1);
}

export const std = (a: ArrayLike<number>): number => Math.sqrt(variance(a));

/** Quantile of an already ascending-sorted array, with linear interpolation. */
export function quantileSorted(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (!n) return NaN;
  const pos = (n - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function quantile(a: ArrayLike<number>, q: number): number {
  return quantileSorted(Float64Array.from(a).sort(), q);
}

export function covariance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return NaN;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb);
  return s / (n - 1);
}

export function correlation(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  const sa = std(Array.from(a).slice(0, n));
  const sb = std(Array.from(b).slice(0, n));
  if (!(sa > 0) || !(sb > 0)) return NaN;
  return covariance(a, b) / (sa * sb);
}

/** ln(P_t / P_{t-1}) for consecutive prices. */
export function logReturns(prices: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) out.push(Math.log(prices[i] / prices[i - 1]));
  return out;
}

/** Simple moving average. First n-1 entries are NaN. */
export function sma(values: ArrayLike<number>, n: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let run = 0;
  for (let i = 0; i < values.length; i++) {
    run += values[i];
    if (i >= n) run -= values[i - n];
    if (i >= n - 1) out[i] = run / n;
  }
  return out;
}

export function lastSma(values: ArrayLike<number>, n: number): number {
  if (values.length < n) return NaN;
  let s = 0;
  for (let i = values.length - n; i < values.length; i++) s += values[i];
  return s / n;
}

/** Exponential moving average with alpha = 2 / (n + 1), seeded with the first value. */
export function ema(values: ArrayLike<number>, n: number): number[] {
  const out: number[] = [];
  const alpha = 2 / (n + 1);
  for (let i = 0; i < values.length; i++) out.push(i === 0 ? values[0] : alpha * values[i] + (1 - alpha) * out[i - 1]);
  return out;
}

/** Wilder's RSI, returned for the latest bar. NaN if there is not enough data. */
export function rsi(prices: ArrayLike<number>, period = 14): number {
  if (prices.length <= period) return NaN;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = prices[i] - prices[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  for (let i = period + 1; i < prices.length; i++) {
    const d = prices[i] - prices[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

/** MACD line, signal line and histogram for the latest bar. */
export function macd(prices: ArrayLike<number>, fast = 12, slow = 26, signal = 9) {
  const f = ema(prices, fast);
  const s = ema(prices, slow);
  const line = f.map((v, i) => v - s[i]);
  const sig = ema(line, signal);
  const i = line.length - 1;
  return { macd: line[i], signal: sig[i], hist: line[i] - sig[i] };
}

/** Ordinary least squares fit of y on x. */
export function linearRegression(x: ArrayLike<number>, y: ArrayLike<number>) {
  const n = Math.min(x.length, y.length);
  const mx = mean(Array.from(x).slice(0, n));
  const my = mean(Array.from(y).slice(0, n));
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
    syy += (y[i] - my) ** 2;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const r2 = sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
  let rss = 0;
  for (let i = 0; i < n; i++) rss += (y[i] - (intercept + slope * x[i])) ** 2;
  return { slope, intercept, r2, residualStd: n > 2 ? Math.sqrt(rss / (n - 2)) : NaN };
}

/** Largest peak-to-trough fall (<= 0) and the current fall from the running peak. */
export function drawdowns(prices: ArrayLike<number>): { max: number; current: number } {
  let peak = -Infinity;
  let max = 0;
  let current = 0;
  for (let i = 0; i < prices.length; i++) {
    peak = Math.max(peak, prices[i]);
    current = prices[i] / peak - 1;
    max = Math.min(max, current);
  }
  return { max, current };
}

/**
 * RiskMetrics-style EWMA variance. `oneStep[i]` is the variance forecast made
 * *before* seeing return i (so it only uses returns 0..i-1 once past warm-up);
 * `next` is the forecast for the bar after the last return.
 */
export function ewmaVariance(returns: ArrayLike<number>, lambda = 0.94, warmup = 20) {
  const n = returns.length;
  const k = Math.max(2, Math.min(warmup, n));
  let v = 0;
  for (let i = 0; i < k; i++) v += returns[i] * returns[i];
  v /= k;
  const oneStep: number[] = [];
  for (let i = 0; i < n; i++) {
    oneStep.push(v);
    v = lambda * v + (1 - lambda) * returns[i] * returns[i];
  }
  return { oneStep, next: v };
}

/** Standard normal CDF (Abramowitz & Stegun 26.2.17, |error| < 7.5e-8). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}

/** Inverse standard normal CDF (Acklam's rational approximation, rel. error ~1e-9). */
export function normalInv(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - plow) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
