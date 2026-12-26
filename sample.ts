/** Synthetic price generators. Used by the tests and to create the demo CSV files. */
import { makeGaussian, mulberry32 } from './rng';
import type { PriceSeries } from './csv';

export interface GbmSpec {
  n: number;
  mu: number; // annual log drift
  sigma: number; // annual volatility
  s0?: number;
  seed?: number;
  start?: number; // epoch ms
  ticker?: string;
}

/** Daily business-day series from geometric Brownian motion (weekends skipped). */
export function simulateGbm(spec: GbmSpec): PriceSeries {
  const { n, mu, sigma, s0 = 100, seed = 1, start = Date.UTC(2020, 0, 6), ticker = 'SYNTH' } = spec;
  const g = makeGaussian(mulberry32(seed));
  const dt = 1 / 252;
  const dates: number[] = [];
  const close: number[] = [];
  let t = start;
  let p = s0;
  while (dates.length < n) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      dates.push(t);
      close.push(p);
      p *= Math.exp((mu - 0.5 * sigma * sigma) * dt + sigma * Math.sqrt(dt) * g());
    }
    t += 86_400_000;
  }
  return { ticker, name: ticker, source: 'synthetic', closeColumn: 'Close', dates, close, periodsPerYear: 252 };
}

/** Synthetic series with volatility clustering (so the data is NOT exactly the model's assumption). */
export function simulateClustered(n: number, seed = 7, ticker = 'CLUSTER'): PriceSeries {
  const g = makeGaussian(mulberry32(seed));
  const base = simulateGbm({ n, mu: 0.08, sigma: 0.2, seed, ticker });
  let v = 0.0001;
  const close: number[] = [100];
  for (let i = 1; i < n; i++) {
    const r = 0.0003 + Math.sqrt(v) * g();
    v = 0.000005 + 0.08 * r * r + 0.9 * v;
    close.push(close[i - 1] * Math.exp(r));
  }
  return { ...base, close };
}

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Yahoo-Finance-style CSV text for a series (with synthetic OHLC and volume). */
export function toYahooCsv(s: PriceSeries, seed = 3): string {
  const g = makeGaussian(mulberry32(seed));
  const lines = ['Date,Open,High,Low,Close,Adj Close,Volume'];
  for (let i = 0; i < s.dates.length; i++) {
    const c = s.close[i];
    const o = i ? s.close[i - 1] * (1 + 0.002 * g()) : c;
    const hi = Math.max(o, c) * (1 + Math.abs(0.004 * g()));
    const lo = Math.min(o, c) * (1 - Math.abs(0.004 * g()));
    const vol = Math.round(2_000_000 * Math.exp(0.35 * g()));
    lines.push(`${iso(s.dates[i])},${o.toFixed(2)},${hi.toFixed(2)},${lo.toFixed(2)},${c.toFixed(2)},${c.toFixed(2)},${vol}`);
  }
  return lines.join('\n') + '\n';
}
