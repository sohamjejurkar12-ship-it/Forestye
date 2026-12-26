import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyse } from './analysis'
import { backtest } from './backtest'
import { parseStockCsv } from './csv'

// End to end: every bundled demo file goes CSV -> parse -> forecast -> signal -> backtest.
const dir = 'public/sample-data'
const files = readdirSync(dir).filter((f) => f.endsWith('.csv'))

describe('demo files, end to end', () => {
  it('ships at least three demo files', () => expect(files.length).toBeGreaterThanOrEqual(3))

  it.each(files)('%s imports, forecasts and backtests without errors', (file) => {
    const out = parseStockCsv(readFileSync(`${dir}/${file}`, 'utf8'), file)
    expect(out.error).toBeNull()
    const s = out.series!
    expect(s.close.length).toBeGreaterThan(700)
    expect(s.open && s.high && s.low && s.volume).toBeTruthy()
    for (const months of [1, 3, 6, 12]) {
      const a = analyse(s, { horizonMonths: months, method: 'fhs', collectFan: true })
      const q = a.forecast.terminal.price
      expect(q.q05).toBeLessThan(q.q50)
      expect(q.q50).toBeLessThan(q.q95)
      expect(a.forecast.fan!.steps).toHaveLength(a.horizonBars)
      expect(Number.isFinite(a.signal.score)).toBe(true)
    }
    const bt = backtest(s.close, { horizon: 63, periodsPerYear: s.periodsPerYear })
    expect(bt.ok).toBe(true)
    expect(bt.coverage90).toBeGreaterThan(0.5)
  })
})
