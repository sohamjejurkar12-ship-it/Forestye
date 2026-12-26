import { describe, expect, it } from 'vitest'
import { backtest, describeBacktest } from './backtest'
import { simulateGbm } from './sample'

describe('backtest: honesty checks', () => {
  it('never lets the model see the future', () => {
    // Two histories that agree up to bar K and then diverge wildly. Any forecast made at an
    // origin <= K must be identical, otherwise information is leaking backwards in time.
    const K = 450
    const a = simulateGbm({ n: 700, mu: 0.08, sigma: 0.2, seed: 21 })
    const futureB = simulateGbm({ n: 700, mu: -0.9, sigma: 0.8, seed: 22, s0: a.close[K] })
    const b = [...a.close.slice(0, K + 1), ...futureB.close.slice(1, 700 - K)]
    const opts = { horizon: 21, periodsPerYear: 252, paths: 300 }
    const ra = backtest(a.close, opts)
    const rb = backtest(b, opts)
    const early = ra.points.filter((p) => p.index <= K)
    expect(early.length).toBeGreaterThan(10)
    for (const p of early) {
      const q = rb.points.find((x) => x.index === p.index)!
      expect(q.q05).toBe(p.q05)
      expect(q.q50).toBe(p.q50)
      expect(q.q95).toBe(p.q95)
      expect(q.probUp).toBe(p.probUp)
      expect(q.score).toBe(p.score)
    }
    // ...while the outcomes at those origins can differ (so the test is not vacuous).
    expect(ra.points.some((p) => p.index <= K && rb.points.find((x) => x.index === p.index)!.realised !== p.realised)).toBe(true)
  })

  it('is calibrated on data that really follows the model (known-answer test)', () => {
    // Average over several independent synthetic stocks to reduce sampling noise.
    const cov90: number[] = []
    const cov50: number[] = []
    for (const seed of [31, 32, 33, 34, 35, 36]) {
      const s = simulateGbm({ n: 1600, mu: 0.08, sigma: 0.22, seed })
      const r = backtest(s.close, { horizon: 21, periodsPerYear: 252, method: 'gbm', paths: 800 })
      expect(r.ok).toBe(true)
      cov90.push(r.coverage90)
      cov50.push(r.coverage50)
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
    expect(avg(cov90)).toBeGreaterThan(0.86)
    expect(avg(cov90)).toBeLessThan(0.96)
    expect(avg(cov50)).toBeGreaterThan(0.42)
    expect(avg(cov50)).toBeLessThan(0.6)
  })

  it('reports an honest failure when there is not enough history', () => {
    const s = simulateGbm({ n: 150, mu: 0.05, sigma: 0.2, seed: 1 })
    const r = backtest(s.close, { horizon: 63, periodsPerYear: 252 })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/not enough history/i)
    expect(describeBacktest(r).calibration).toBe('unknown')
  })

  it('splits results into buy / hold / sell buckets that add up', () => {
    const s = simulateGbm({ n: 900, mu: 0.1, sigma: 0.25, seed: 41 })
    const r = backtest(s.close, { horizon: 21, periodsPerYear: 252, paths: 400 })
    expect(r.signals.buy.n + r.signals.hold.n + r.signals.sell.n).toBe(r.origins)
    expect(r.points).toHaveLength(r.origins)
  })

  it('describes calibration in plain language', () => {
    const base = backtest(simulateGbm({ n: 700, mu: 0.1, sigma: 0.2, seed: 2 }).close, { horizon: 21, periodsPerYear: 252, paths: 300 })
    expect(describeBacktest({ ...base, coverage90: 0.9, origins: 80 }).calibration).toBe('good')
    expect(describeBacktest({ ...base, coverage90: 0.7, origins: 80 }).calibration).toBe('overconfident')
    expect(describeBacktest({ ...base, coverage90: 0.99, origins: 80 }).calibration).toBe('wide')
    expect(describeBacktest({ ...base, coverage90: 0.9, origins: 5 }).calibration).toBe('unknown')
  })
})

describe('signal verdict', () => {
  it('needs enough Buy and Sell windows, then compares them', async () => {
    const { describeSignal } = await import('./backtest')
    const base = backtest(simulateGbm({ n: 700, mu: 0.1, sigma: 0.2, seed: 2 }).close, { horizon: 21, periodsPerYear: 252, paths: 300 })
    const mk = (buy: number, sell: number, n = 20) => ({ ...base, ok: true, signals: { ...base.signals, buy: { n, avgReturn: buy, hitRate: 0.5 }, sell: { n, avgReturn: sell, hitRate: 0.5 } } })
    expect(describeSignal(mk(0.05, -0.02)).edge).toBe('positive')
    expect(describeSignal(mk(-0.01, 0.03)).edge).toBe('none')
    expect(describeSignal(mk(0.05, -0.02, 3)).edge).toBe('unknown')
  })
})
