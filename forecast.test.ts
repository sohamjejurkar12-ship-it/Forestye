import { describe, expect, it } from 'vitest'
import { forecast } from './forecast'
import { simulateClustered, simulateGbm } from './sample'
import { normalCdf, normalInv } from './stats'

const gbm = (mu: number, sigma: number, seed = 5, n = 800) => simulateGbm({ n, mu, sigma, seed })
const logRet = (x: number) => Math.log(1 + x)

describe('forecast: reproducibility and shape', () => {
  const s = gbm(0.1, 0.25)
  it('is deterministic for a seed and changes with another', () => {
    const a = forecast(s.close, { horizon: 63, seed: 1 })
    const b = forecast(s.close, { horizon: 63, seed: 1 })
    const c = forecast(s.close, { horizon: 63, seed: 2 })
    expect(a).toEqual(b)
    expect(c.terminal.price.q50).not.toBe(a.terminal.price.q50)
  })
  it('returns ordered percentiles consistent with the last price', () => {
    for (const method of ['fhs', 'gbm'] as const) {
      const f = forecast(s.close, { horizon: 63, method })
      const q = f.terminal.price
      expect([q.q05, q.q10, q.q25, q.q50, q.q75, q.q90, q.q95]).toEqual([...[q.q05, q.q10, q.q25, q.q50, q.q75, q.q90, q.q95]].sort((x, y) => x - y))
      expect(q.q50).toBeCloseTo(f.lastPrice * (1 + f.terminal.ret.q50), 8)
      expect(f.terminal.probUp).toBeGreaterThan(0)
      expect(f.terminal.probUp).toBeLessThan(1)
      expect(f.terminal.cvar5).toBeLessThan(f.terminal.ret.q05)
    }
  })
  it('builds a fan that widens with the horizon', () => {
    const f = forecast(s.close, { horizon: 40, collectFan: true })
    const fan = f.fan!
    expect(fan.steps).toHaveLength(40)
    for (let i = 0; i < 40; i++) {
      expect(fan.q05[i]).toBeLessThan(fan.q50[i])
      expect(fan.q50[i]).toBeLessThan(fan.q95[i])
    }
    expect(fan.q95[39] - fan.q05[39]).toBeGreaterThan(fan.q95[0] - fan.q05[0])
    expect(fan.q50[39]).toBeCloseTo(f.terminal.price.q50, 6)
  })
  it('rejects bad input', () => {
    expect(() => forecast(s.close.slice(0, 20), { horizon: 10 })).toThrow(/at least/i)
    expect(() => forecast([...s.close.slice(0, 100), -5], { horizon: 10 })).toThrow(/positive/i)
    expect(() => forecast([...s.close.slice(0, 100), NaN], { horizon: 10 })).toThrow(/positive/i)
  })
})

describe('forecast: Monte Carlo agrees with closed-form maths', () => {
  // With GBM shocks and constant volatility the terminal log return is exactly normal with
  // mean H*m and variance H*sigma^2, so the simulated percentiles must match the formula.
  const s = gbm(0.1, 0.25, 9, 1000)
  const f = forecast(s.close, { horizon: 63, method: 'gbm', volMode: 'constant', paths: 80_000, seed: 3 })
  const { terminalMean: mu, terminalSd: sd } = f.model

  it.each([
    ['q05', 0.05],
    ['q25', 0.25],
    ['q50', 0.5],
    ['q75', 0.75],
    ['q95', 0.95],
  ] as const)('%s matches the lognormal quantile', (key, p) => {
    expect(logRet(f.terminal.ret[key])).toBeCloseTo(mu + normalInv(p) * sd, 2)
  })
  it('P(gain) matches the normal CDF', () => {
    expect(f.terminal.probUp).toBeCloseTo(normalCdf(mu / sd), 2)
  })
  it('terminal sd equals sigma * sqrt(horizon)', () => {
    expect(sd).toBeCloseTo(f.model.sigmaLongAnnual * Math.sqrt(63 / 252), 8)
  })
  it('expected simple return matches exp(mu + sd^2/2) - 1', () => {
    expect(f.terminal.expectedReturn).toBeCloseTo(Math.exp(mu + (sd * sd) / 2) - 1, 2)
  })
  it('the 10%-drawdown touch probability is at least the chance of ending 10% down', () => {
    const endBelow = normalCdf((Math.log(0.9) - mu) / sd)
    expect(f.terminal.probDrawdown10).toBeGreaterThanOrEqual(endBelow - 0.01)
  })
})

describe('forecast: drift shrinkage', () => {
  it('keeps kappa in (0, 1) and between the historical and prior drift', () => {
    const f = forecast(gbm(0.4, 0.3).close, { horizon: 21 })
    const { kappa, muHistAnnual, muUsedAnnual } = f.model
    expect(kappa).toBeGreaterThan(0)
    expect(kappa).toBeLessThan(1)
    const lo = Math.min(muHistAnnual, 0.05)
    const hi = Math.max(muHistAnnual, 0.05)
    expect(muUsedAnnual).toBeGreaterThanOrEqual(lo - 1e-9)
    expect(muUsedAnnual).toBeLessThanOrEqual(hi + 1e-9)
  })
  it('trusts history more when there is more of it and when it is calmer', () => {
    const base = { horizon: 21, lookback: 5000 }
    const short = forecast(gbm(0.1, 0.25, 1, 250).close, base).model.kappa
    const long = forecast(gbm(0.1, 0.25, 1, 2000).close, base).model.kappa
    const calm = forecast(gbm(0.1, 0.1, 1, 500).close, base).model.kappa
    const wild = forecast(gbm(0.1, 0.5, 1, 500).close, base).model.kappa
    expect(long).toBeGreaterThan(short)
    expect(calm).toBeGreaterThan(wild)
  })
  it('a strong, quiet uptrend gives a high chance of gain and a downtrend a low one', () => {
    expect(forecast(gbm(0.6, 0.05).close, { horizon: 63 }).terminal.probUp).toBeGreaterThan(0.9)
    expect(forecast(gbm(-0.6, 0.05).close, { horizon: 63 }).terminal.probUp).toBeLessThan(0.1)
  })
})

describe('forecast: volatility', () => {
  it('starts from current (EWMA) volatility and reverts toward the long-run level', () => {
    const calm = simulateGbm({ n: 600, mu: 0.05, sigma: 0.12, seed: 4 })
    const close = [...calm.close]
    // a turbulent final month
    const shock = simulateGbm({ n: 22, mu: 0, sigma: 0.9, seed: 8, s0: close[close.length - 1] })
    close.push(...shock.close.slice(1))
    const mr = forecast(close, { horizon: 63, method: 'gbm', volMode: 'mean-reverting' })
    const ct = forecast(close, { horizon: 63, method: 'gbm', volMode: 'constant' })
    expect(mr.model.sigmaNowAnnual).toBeGreaterThan(mr.model.sigmaLongAnnual)
    const lo = ct.model.sigmaLongAnnual * Math.sqrt(63 / 252)
    const hi = mr.model.sigmaNowAnnual * Math.sqrt(63 / 252)
    expect(mr.model.terminalSd).toBeGreaterThan(lo)
    expect(mr.model.terminalSd).toBeLessThan(hi)
  })
  it('works on data with volatility clustering and stays finite', () => {
    const f = forecast(simulateClustered(1200).close, { horizon: 126, collectFan: true })
    expect(Object.values(f.terminal.price).every(Number.isFinite)).toBe(true)
    expect(f.fan!.q95.every(Number.isFinite)).toBe(true)
  })
})
