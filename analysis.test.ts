import { describe, expect, it } from 'vitest'
import { analyse, BUY_THRESHOLD, horizonToBars, indexAtOrBefore, WEIGHTS } from './analysis'
import { simulateGbm } from './sample'

describe('signal', () => {
  it('weights add to one and contributions add to the score', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
    const a = analyse(simulateGbm({ n: 600, mu: 0.1, sigma: 0.25, seed: 1 }), { horizonMonths: 3, method: 'fhs' })
    expect(a.signal.factors.reduce((s, f) => s + f.contribution, 0)).toBeCloseTo(a.signal.score, 12)
    expect(a.signal.factors.every((f) => Math.abs(f.value) <= 1)).toBe(true)
    expect(Math.abs(a.signal.score)).toBeLessThanOrEqual(1)
  })
  it('says buy for a strong steady uptrend and sell for a strong steady downtrend', () => {
    const up = analyse(simulateGbm({ n: 600, mu: 0.7, sigma: 0.08, seed: 3 }), { horizonMonths: 3, method: 'fhs' })
    const down = analyse(simulateGbm({ n: 600, mu: -0.7, sigma: 0.08, seed: 3 }), { horizonMonths: 3, method: 'fhs' })
    expect(up.signal.label).toBe('buy')
    expect(up.signal.score).toBeGreaterThan(BUY_THRESHOLD)
    expect(down.signal.label).toBe('sell')
    expect(down.signal.score).toBeLessThan(-BUY_THRESHOLD)
  })
})

describe('analyse', () => {
  const s = simulateGbm({ n: 1000, mu: 0.1, sigma: 0.25, seed: 6 })
  const a = analyse(s, { horizonMonths: 3, method: 'fhs' })

  it('converts the horizon to bars for the data frequency', () => {
    expect(horizonToBars(3, 252)).toBe(63)
    expect(horizonToBars(12, 252)).toBe(252)
    expect(horizonToBars(3, 52)).toBe(13)
    expect(horizonToBars(1, 12)).toBe(1)
    expect(a.horizonBars).toBe(63)
  })
  it('computes the latest move correctly', () => {
    const n = s.close.length
    expect(a.last).toBe(s.close[n - 1])
    expect(a.changePct).toBeCloseTo(s.close[n - 1] / s.close[n - 2] - 1, 12)
    expect(a.asOf).toBe(s.dates[n - 1])
  })
  it('returns finite numbers everywhere for a long history', () => {
    const bad: string[] = []
    const walk = (v: unknown, path: string) => {
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) bad.push(path)
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`))
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`)
    }
    walk(a, 'analysis')
    expect(bad).toEqual([])
  })
  it('leaves period returns empty when the history is too short', () => {
    const short = analyse(simulateGbm({ n: 90, mu: 0.1, sigma: 0.25, seed: 2 }), { horizonMonths: 1, method: 'gbm' })
    expect(short.periods.find((p) => p.label === '1Y')!.value).toBeNull()
    expect(short.periods.find((p) => p.label === '1M')!.value).not.toBeNull()
  })
  it('measures drawdown and risk sensibly', () => {
    expect(a.risk.maxDrawdown).toBeLessThanOrEqual(a.risk.currentDrawdown)
    expect(a.risk.maxDrawdown).toBeLessThan(0)
    expect(a.risk.annVol).toBeGreaterThan(0.15)
    expect(a.risk.annVol).toBeLessThan(0.35)
    expect(a.tech.rsi14).toBeGreaterThanOrEqual(0)
    expect(a.tech.rsi14).toBeLessThanOrEqual(100)
  })
  it('finds the last bar on or before a date', () => {
    const d = [10, 20, 30]
    expect(indexAtOrBefore(d, 5)).toBe(-1)
    expect(indexAtOrBefore(d, 20)).toBe(1)
    expect(indexAtOrBefore(d, 25)).toBe(1)
    expect(indexAtOrBefore(d, 99)).toBe(2)
  })
})
