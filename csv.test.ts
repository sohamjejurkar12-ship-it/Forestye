import { describe, expect, it } from 'vitest'
import { deriveTicker, parseDateCell, parseDelimited, parseNumber, parseStockCsv, uniqueTicker } from './csv'
import { simulateGbm, toYahooCsv } from './sample'

const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d)

describe('parseNumber', () => {
  it.each([
    ['231.42', 231.42],
    ['1,234.50', 1234.5],
    ['1.234,56', 1234.56],
    ['12,5', 12.5],
    ['1,234', 1234],
    ['$231.42', 231.42],
    ['₹2,450.10', 2450.1],
    ['Rs. 99', 99],
    ['1.2M', 1_200_000],
    ['350K', 350_000],
    ['(12.5)', -12.5],
    ['-3.2', -3.2],
  ])('reads %s', (raw, expected) => expect(parseNumber(raw)).toBeCloseTo(expected, 6))
  it.each(['', '-', 'null', 'N/A', 'abc', '#N/A'])('rejects %j', (raw) => expect(parseNumber(raw)).toBeNaN())
})

describe('parseDateCell', () => {
  it('reads common formats', () => {
    expect(parseDateCell('2025-12-16')).toBe(day(2025, 12, 16))
    expect(parseDateCell('2025/12/16 09:30:00')).toBe(day(2025, 12, 16))
    expect(parseDateCell('20251216')).toBe(day(2025, 12, 16))
    expect(parseDateCell('16-Dec-2025')).toBe(day(2025, 12, 16))
    expect(parseDateCell('Dec 16, 2025')).toBe(day(2025, 12, 16))
    expect(parseDateCell('16/12/2025', 'dmy')).toBe(day(2025, 12, 16))
    expect(parseDateCell('12/16/2025', 'mdy')).toBe(day(2025, 12, 16))
    expect(parseDateCell('1765843200')).toBe(day(2025, 12, 16))
  })
  it('rejects impossible dates', () => {
    expect(parseDateCell('2025-02-30')).toBeNaN()
    expect(parseDateCell('hello')).toBeNaN()
    expect(parseDateCell('')).toBeNaN()
  })
})

describe('parseDelimited', () => {
  it('handles quotes, escaped quotes, CRLF and BOM', () => {
    const rows = parseDelimited('\uFEFFa,b\r\n"1,234.5","he said ""hi"""\r\n')
    expect(rows).toEqual([['a', 'b'], ['1,234.5', 'he said "hi"']])
  })
  it('detects semicolons and tabs', () => {
    expect(parseDelimited('a;b\n1;2')[1]).toEqual(['1', '2'])
    expect(parseDelimited('a\tb\n1\t2')[1]).toEqual(['1', '2'])
  })
})

describe('parseStockCsv', () => {
  const series = simulateGbm({ n: 300, mu: 0.1, sigma: 0.25, seed: 2, ticker: 'T' })

  it('reads a Yahoo Finance export', () => {
    const out = parseStockCsv(toYahooCsv(series), 'AAPL.csv')
    expect(out.error).toBeNull()
    const s = out.series!
    expect(s.ticker).toBe('AAPL')
    expect(s.close).toHaveLength(300)
    expect(s.closeColumn).toBe('Adj Close')
    expect(s.periodsPerYear).toBe(252)
    expect(s.open).toBeDefined()
    expect(s.volume).toBeDefined()
    expect(s.close[10]).toBeCloseTo(series.close[10], 1)
  })

  it('scales open/high/low by the adjustment factor', () => {
    const csv = ['Date,Open,High,Low,Close,Adj Close,Volume']
    for (let i = 0; i < 80; i++) {
      const d = new Date(day(2024, 1, 1) + i * 86_400_000).toISOString().slice(0, 10)
      csv.push(`${d},100,102,98,100,50,1000`)
    }
    const s = parseStockCsv(csv.join('\n'), 'x.csv').series!
    expect(s.close[0]).toBe(50)
    expect(s.open![0]).toBe(50)
    expect(s.high![0]).toBe(51)
  })

  it('reads newest-first Investing.com style files with suffixes and quoted thousands', () => {
    const lines = ['"Date","Price","Open","High","Low","Vol.","Change %"']
    for (let i = 0; i < 90; i++) {
      const t = day(2025, 6, 30) - i * 86_400_000
      const d = new Date(t)
      if ([0, 6].includes(d.getUTCDay())) continue
      const label = d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' })
      lines.push(`"${label}","${(1000 + i).toLocaleString('en-US')}.50","1,000.00","1,010.00","990.00","1.2M","0.5%"`)
    }
    const out = parseStockCsv(lines.join('\n'), 'Infosys Historical Data.csv')
    expect(out.error).toBeNull()
    const s = out.series!
    expect(s.ticker).toBe('INFOSYS')
    expect(s.dates[0]).toBeLessThan(s.dates[s.dates.length - 1])
    expect(s.close[s.close.length - 1]).toBeCloseTo(1000.5, 6)
    expect(s.volume![0]).toBe(1_200_000)
  })

  it('reads an NSE style file and picks CLOSE rather than PREV. CLOSE or LTP', () => {
    const lines = ['Date ,series ,OPEN ,HIGH ,LOW ,PREV. CLOSE ,LTP ,CLOSE ,VWAP ,VOLUME ']
    for (let i = 0; i < 120; i++) {
      const d = new Date(day(2025, 1, 1) + i * 86_400_000)
      if ([0, 6].includes(d.getUTCDay())) continue
      const lab = `${String(d.getUTCDate()).padStart(2, '0')}-${['Jan', 'Feb', 'Mar', 'Apr'][d.getUTCMonth()]}-2025`
      lines.push(`${lab},EQ,"2,400.00","2,450.00","2,390.00","2,401.00","2,433.00","2,${400 + i}.00","2,420.00","1,234,567"`)
    }
    const s = parseStockCsv(lines.join('\n'), 'RELIANCE.NS.csv').series!
    expect(s.ticker).toBe('RELIANCE.NS')
    expect(s.close[0]).toBe(2400)
  })

  it('reads semicolon files with decimal commas and day.month.year dates', () => {
    const lines = ['Datum;Close']
    for (let i = 0; i < 100; i++) {
      const d = new Date(day(2025, 1, 1) + i * 86_400_000)
      if ([0, 6].includes(d.getUTCDay())) continue
      lines.push(`${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.2025;1.${200 + i},50`)
    }
    // "Datum" is not a known header, so the importer falls back to the first column.
    const out = parseStockCsv(lines.join('\n'), 'sap.csv')
    expect(out.error).toBeNull()
    expect(out.series!.dates[0]).toBe(day(2025, 1, 1))
    expect(out.series!.close[0]).toBeCloseTo(1200.5, 6)
  })

  it('reads the new multi-row yfinance header', () => {
    const lines = ['Price,Close,High,Low,Open,Volume', 'Ticker,AAPL,AAPL,AAPL,AAPL,AAPL', 'Date,,,,,']
    for (let i = 0; i < 100; i++) {
      const d = new Date(day(2024, 1, 1) + i * 86_400_000)
      if ([0, 6].includes(d.getUTCDay())) continue
      lines.push(`${d.toISOString().slice(0, 10)},${100 + i},${101 + i},${99 + i},${100 + i},5000`)
    }
    const out = parseStockCsv(lines.join('\n'), 'aapl.csv')
    expect(out.error).toBeNull()
    expect(out.series!.close[0]).toBe(100)
  })

  it('works out day/month vs month/day from the data', () => {
    const mk = (fmt: (d: Date) => string) => {
      const lines = ['Date,Close']
      for (let i = 0; i < 90; i++) {
        const d = new Date(day(2025, 3, 3) + i * 86_400_000)
        if ([0, 6].includes(d.getUTCDay())) continue
        lines.push(`${fmt(d)},${100 + i}`)
      }
      return parseStockCsv(lines.join('\n'), 'z.csv').series!
    }
    const p = (n: number) => String(n).padStart(2, '0')
    const us = mk((d) => `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}/2025`)
    const eu = mk((d) => `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/2025`)
    expect(us.dates[0]).toBe(day(2025, 3, 3))
    expect(eu.dates[0]).toBe(day(2025, 3, 3))
  })

  it('merges duplicate dates, sorts, and reports skipped rows', () => {
    const lines = ['Date,Close']
    for (let i = 0; i < 80; i++) lines.push(`${new Date(day(2025, 1, 1) + i * 86_400_000).toISOString().slice(0, 10)},${100 + i}`)
    lines.push('2025-01-05,555', '2025-01-06,abc')
    lines.push(...lines.slice(1, 4))
    const out = parseStockCsv(lines.join('\n'), 'd.csv')
    expect(out.error).toBeNull()
    const dates = out.series!.dates
    expect(new Set(dates).size).toBe(dates.length)
    expect([...dates].sort((a, b) => a - b)).toEqual(dates)
    expect(out.warnings.join(' ')).toMatch(/duplicate/i)
    expect(out.warnings.join(' ')).toMatch(/skipped/i)
  })

  it('detects weekly, monthly and 7-day-a-week data', () => {
    const mk = (step: number, n: number) => ['Date,Close', ...Array.from({ length: n }, (_, i) => `${new Date(day(2020, 1, 1) + i * step * 86_400_000).toISOString().slice(0, 10)},${100 + i}`)].join('\n')
    expect(parseStockCsv(mk(7, 100), 'w.csv').series!.periodsPerYear).toBe(52)
    expect(parseStockCsv(mk(30, 100), 'm.csv').series!.periodsPerYear).toBe(12)
    expect(parseStockCsv(mk(1, 200), 'c.csv').series!.periodsPerYear).toBe(365)
  })

  it('gives clear errors', () => {
    expect(parseStockCsv('', 'a.csv').error).toMatch(/empty/i)
    expect(parseStockCsv('Date,Foo\n2025-01-01,1\n2025-01-02,2', 'a.csv').error).toMatch(/price column/i)
    expect(parseStockCsv('Close,Foo\n1,2\n3,4', 'a.csv').error).toMatch(/date column/i)
    expect(parseStockCsv('Date,Close\n2025-01-01,1\n2025-01-02,2', 'a.csv').error).toMatch(/at least 60/i)
    const yearly = ['Date,Close', ...Array.from({ length: 70 }, (_, i) => `${1950 + i}-06-30,${10 + i}`)].join('\n')
    expect(parseStockCsv(yearly, 'a.csv').error).toMatch(/daily, weekly or monthly/i)
  })

  it('warns about probable unadjusted splits and short history', () => {
    const lines = ['Date,Close']
    for (let i = 0; i < 100; i++) lines.push(`${new Date(day(2024, 1, 1) + i * 86_400_000).toISOString().slice(0, 10)},${i < 50 ? 400 : 100}`)
    const out = parseStockCsv(lines.join('\n'), 's.csv')
    expect(out.warnings.join(' ')).toMatch(/split/i)
    expect(out.warnings.join(' ')).toMatch(/history/i)
  })
})

describe('ticker helpers', () => {
  it.each([
    ['AAPL.csv', 'AAPL'],
    ['reliance.ns (1).csv', 'RELIANCE.NS'],
    ['TCS - historical data.csv', 'TCS'],
    ['HistoricalData_1700000000.csv', 'STOCK'],
    ['C:\\Users\\me\\Downloads\\msft.csv', 'MSFT'],
  ])('%s -> %s', (file, expected) => expect(deriveTicker(file)).toBe(expected))
  it('makes names unique', () => {
    expect(uniqueTicker(['AAPL'], 'AAPL')).toBe('AAPL-2')
    expect(uniqueTicker(['AAPL', 'AAPL-2'], 'AAPL')).toBe('AAPL-3')
    expect(uniqueTicker(['AAPL'], 'MSFT')).toBe('MSFT')
  })
})
