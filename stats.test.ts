import { describe, expect, it } from 'vitest'
import { makeGaussian, mulberry32 } from './rng'
import { correlation, drawdowns, ema, ewmaVariance, linearRegression, logReturns, mean, normalCdf, normalInv, quantile, rsi, sma, std, variance } from './stats'

describe('descriptive statistics', () => {
  it('computes mean and sample variance', () => {
    const x = [2, 4, 4, 4, 5, 5, 7, 9]
    expect(mean(x)).toBe(5)
    expect(variance(x)).toBeCloseTo(32 / 7, 12)
    expect(std(x)).toBeCloseTo(Math.sqrt(32 / 7), 12)
  })
  it('interpolates quantiles', () => {
    const x = [5, 1, 3, 2, 4]
    expect(quantile(x, 0.5)).toBe(3)
    expect(quantile(x, 0.25)).toBe(2)
    expect(quantile(x, 0.9)).toBeCloseTo(4.6, 12)
    expect(quantile(x, 0)).toBe(1)
    expect(quantile(x, 1)).toBe(5)
  })
  it('computes log returns', () => {
    const r = logReturns([100, 110, 99])
    expect(r[0]).toBeCloseTo(Math.log(1.1), 12)
    expect(r[1]).toBeCloseTo(Math.log(0.9), 12)
  })
  it('computes correlation of perfectly related series', () => {
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 12)
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1, 12)
    expect(correlation([1, 1, 1], [1, 2, 3])).toBeNaN()
  })
})

describe('moving averages and indicators', () => {
  it('sma pads the start with NaN', () => {
    const s = sma([1, 2, 3, 4, 5], 3)
    expect(s.slice(0, 2).every(Number.isNaN)).toBe(true)
    expect(s.slice(2)).toEqual([2, 3, 4])
  })
  it('ema of a constant is that constant', () => {
    expect(ema([7, 7, 7, 7], 3).every((v) => v === 7)).toBe(true)
  })
  it('rsi matches the textbook Wilder example', () => {
    const p = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28]
    expect(rsi(p, 14)).toBeCloseTo(70.53, 0)
  })
  it('rsi saturates at 100 and 0', () => {
    expect(rsi(Array.from({ length: 30 }, (_, i) => 100 + i), 14)).toBe(100)
    expect(rsi(Array.from({ length: 30 }, (_, i) => 100 - i), 14)).toBeCloseTo(0, 9)
  })
  it('regression recovers an exact line', () => {
    const x = [0, 1, 2, 3, 4]
    const f = linearRegression(x, x.map((v) => 2 * v + 1))
    expect(f.slope).toBeCloseTo(2, 12)
    expect(f.intercept).toBeCloseTo(1, 12)
    expect(f.r2).toBeCloseTo(1, 12)
  })
  it('drawdowns measure the worst and current fall from the peak', () => {
    const d = drawdowns([100, 120, 90, 110])
    expect(d.max).toBeCloseTo(90 / 120 - 1, 12)
    expect(d.current).toBeCloseTo(110 / 120 - 1, 12)
  })
  it('ewma variance equals r^2 for constant-size returns', () => {
    const r = Array.from({ length: 200 }, (_, i) => (i % 2 ? 0.01 : -0.01))
    expect(ewmaVariance(r).next).toBeCloseTo(0.0001, 10)
  })
})

describe('normal distribution', () => {
  it('cdf matches reference values', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7)
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4)
    expect(normalCdf(-1)).toBeCloseTo(0.158655, 5)
  })
  it('inverse cdf round-trips', () => {
    expect(normalInv(0.975)).toBeCloseTo(1.959964, 5)
    for (const p of [0.001, 0.05, 0.3, 0.5, 0.8, 0.99]) expect(normalCdf(normalInv(p))).toBeCloseTo(p, 6)
  })
})

describe('random numbers', () => {
  it('is reproducible for a seed and differs across seeds', () => {
    const a = mulberry32(5)
    const b = mulberry32(5)
    const c = mulberry32(6)
    const xs = [a(), a(), a()]
    expect([b(), b(), b()]).toEqual(xs)
    expect(c()).not.toBe(xs[0])
    expect(xs.every((v) => v >= 0 && v < 1)).toBe(true)
  })
  it('produces standard normal draws', () => {
    const g = makeGaussian(mulberry32(11))
    const xs = Array.from({ length: 60_000 }, g)
    expect(Math.abs(mean(xs))).toBeLessThan(0.02)
    expect(Math.abs(std(xs) - 1)).toBeLessThan(0.02)
  })
})
