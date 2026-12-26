import { useEffect, useMemo, useRef, useState } from 'react'
import type { PriceSeries } from '../lib/csv'
import type { ForecastResult } from '../lib/forecast'
import { indexAtOrBefore } from '../lib/analysis'
import { sma } from '../lib/stats'
import { fmtDate, fmtDayMonth, fmtMonthYear, fmtPct, fmtPrice, futureDates } from '../lib/format'

export const RANGES = ['1M', '3M', '6M', '1Y', '2Y', '5Y', 'All'] as const
export type RangeKey = (typeof RANGES)[number]
const RANGE_DAYS: Record<RangeKey, number> = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365, '2Y': 730, '5Y': 1826, All: Infinity }

export function rangeStart(dates: number[], range: RangeKey, minBars = 20): number {
  const n = dates.length
  if (range === 'All') return 0
  const i = Math.max(0, indexAtOrBefore(dates, dates[n - 1] - RANGE_DAYS[range] * 86_400_000))
  return Math.max(0, Math.min(i, n - minBars))
}

function niceTicks(lo: number, hi: number, count = 5): number[] {
  const span = hi - lo || 1
  const raw = span / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v)
  return out
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver((es) => setW(Math.floor(es[0].contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return { ref, width: w > 0 ? w : 820 }
}

const M = { l: 8, r: 64, t: 12, b: 24 }
const axisLabel = (t: number, spanDays: number) => (spanDays > 300 ? fmtMonthYear(t) : fmtDayMonth(t))
const H = 340

interface Props {
  series: PriceSeries
  range: RangeKey
  type: 'Line' | 'Candles'
  sma50: boolean
  sma200: boolean
  volume: boolean
  fan?: ForecastResult['fan'] | null
  currency: string
}

export function PriceChart({ series, range, type, sma50, sma200, volume, fan, currency }: Props) {
  const { ref, width } = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const candles = type === 'Candles' && !!series.open && !!series.high && !!series.low

  const m = useMemo(() => {
    const n = series.close.length
    const start = rangeStart(series.dates, range)
    const vis = n - start
    const steps = fan ? fan.steps.length : 0
    const total = vis + steps
    const plotW = width - M.l - M.r
    const plotH = H - M.t - M.b
    const s50 = sma50 ? sma(series.close, 50).slice(start) : null
    const s200 = sma200 ? sma(series.close, 200).slice(start) : null
    let lo = Infinity
    let hi = -Infinity
    const take = (v: number) => { if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v) } }
    for (let i = start; i < n; i++) {
      if (candles) { take(series.low![i]); take(series.high![i]) } else take(series.close[i])
    }
    s50?.forEach(take)
    s200?.forEach(take)
    if (fan) { fan.q05.forEach(take); fan.q95.forEach(take) }
    const pad = (hi - lo) * 0.06 || hi * 0.05
    lo -= pad
    hi += pad
    const x = (k: number) => M.l + (total <= 1 ? 0 : (k / (total - 1)) * plotW)
    const y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * plotH
    const line = (vals: ArrayLike<number>, offset = 0) => {
      let d = ''
      let pen = false
      for (let i = 0; i < vals.length; i++) {
        if (!Number.isFinite(vals[i])) { pen = false; continue }
        d += `${pen ? 'L' : 'M'}${x(i + offset).toFixed(1)} ${y(vals[i]).toFixed(1)}`
        pen = true
      }
      return d
    }
    const hist = series.close.slice(start)
    const price = line(hist)
    const area = `${price}L${x(vis - 1).toFixed(1)} ${M.t + plotH}L${x(0).toFixed(1)} ${M.t + plotH}Z`
    const band = (up: number[], dn: number[]) => {
      const last = series.close[n - 1]
      const U = [last, ...up]
      const D = [last, ...dn]
      const off = vis - 1
      return `${U.map((v, i) => `${i ? 'L' : 'M'}${x(i + off).toFixed(1)} ${y(v).toFixed(1)}`).join('')}${D.map((_, i) => { const j = D.length - 1 - i; return `L${x(j + off).toFixed(1)} ${y(D[j]).toFixed(1)}` }).join('')}Z`
    }
    const median = fan ? line([series.close[n - 1], ...fan.q50], vis - 1) : ''
    const fut = fan ? futureDates(series.dates[n - 1], steps, series.periodsPerYear) : []
    const yTicks = niceTicks(lo, hi)
    const xTicks = Array.from({ length: 5 }, (_, i) => Math.round((i / 4) * (vis - 1)))
    const maxVol = series.volume ? Math.max(...series.volume.slice(start)) : 0
    return { n, start, vis, steps, total, plotW, plotH, x, y, price, area, s50: s50 ? line(s50) : '', s200: s200 ? line(s200) : '', band90: fan ? band(fan.q95, fan.q05) : '', band50: fan ? band(fan.q75, fan.q25) : '', median, fut, yTicks, xTicks, maxVol, hist }
  }, [series, range, candles, sma50, sma200, fan, width])

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const k = Math.round(((e.clientX - r.left) / r.width) * (m.total - 1))
    setHover(Math.max(0, Math.min(m.total - 1, k)))
  }
  const isFuture = hover !== null && hover >= m.vis
  const hi = hover !== null && !isFuture ? m.start + hover : null
  const hx = hover !== null ? m.x(hover) : 0
  const tipW = 176
  const tipX = hx > width / 2 ? hx - tipW - 12 : hx + 12
  const upColor = (i: number) => (i === 0 ? true : series.close[i] >= series.close[i - 1])
  const bw = Math.max(1, Math.min(10, (m.plotW / m.total) * 0.7))

  return (
    <div ref={ref} className="ws-pc" data-testid="price-chart">
      <svg width={width} height={H} role="img" aria-label={`Price chart for ${series.ticker}`}>
        <defs>
          <linearGradient id="pc-fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#22D3EE" stopOpacity=".22" /><stop offset="1" stopColor="#22D3EE" stopOpacity="0" /></linearGradient>
        </defs>
        {m.yTicks.map((v) => (
          <g key={v}>
            <line className="pc-grid" x1={M.l} x2={width - M.r} y1={m.y(v)} y2={m.y(v)} />
            <text className="pc-axis" x={width - M.r + 6} y={m.y(v) + 3}>{fmtPrice(v, currency).replace(/\.00$/, '')}</text>
          </g>
        ))}
        {m.xTicks.map((i, j) => (
          <text key={i} className="pc-axis" x={m.x(i)} y={H - 6} textAnchor={j === 0 ? 'start' : j === 4 ? 'end' : 'middle'}>
            {axisLabel(series.dates[m.start + i], (series.dates[m.n - 1] - series.dates[m.start]) / 86_400_000)}
          </text>
        ))}
        {volume && series.volume && m.hist.map((_, i) => {
          const h = (series.volume![m.start + i] / (m.maxVol || 1)) * m.plotH * 0.16
          return <rect key={i} className={upColor(m.start + i) ? 'pc-vol up' : 'pc-vol dn'} x={m.x(i) - bw / 2} y={M.t + m.plotH - h} width={bw} height={h} />
        })}
        {m.band90 && <path className="pc-band90" d={m.band90} />}
        {m.band50 && <path className="pc-band50" d={m.band50} />}
        {!candles && <path className="pc-area" d={m.area} />}
        {m.s200 && <path className="pc-sma200" d={m.s200} />}
        {m.s50 && <path className="pc-sma50" d={m.s50} />}
        {candles
          ? m.hist.map((_, i) => {
              const k = m.start + i
              const o = series.open![k]
              const c = series.close[k]
              const up = c >= o
              return (
                <g key={i} className={up ? 'pc-candle up' : 'pc-candle dn'}>
                  <line x1={m.x(i)} x2={m.x(i)} y1={m.y(series.high![k])} y2={m.y(series.low![k])} />
                  <rect x={m.x(i) - bw / 2} y={Math.min(m.y(o), m.y(c))} width={bw} height={Math.max(1, Math.abs(m.y(o) - m.y(c)))} />
                </g>
              )
            })
          : <path className="pc-line" d={m.price} />}
        {m.median && <path className="pc-median" d={m.median} />}
        {fan && <line className="pc-today" x1={m.x(m.vis - 1)} x2={m.x(m.vis - 1)} y1={M.t} y2={M.t + m.plotH} />}
        {fan && <text className="pc-axis" x={m.x(m.vis - 1) + 6} y={M.t + 11}>Forecast</text>}
        {hover !== null && (
          <g pointerEvents="none">
            <line className="pc-cross" x1={hx} x2={hx} y1={M.t} y2={M.t + m.plotH} />
            <circle className="pc-point" cx={hx} cy={m.y(isFuture ? fan!.q50[hover - m.vis] : series.close[hi!])} r="4.5" />
            <g transform={`translate(${tipX} ${M.t + 6})`} className="pc-tip">
              <rect width={tipW} height={isFuture ? 76 : candles ? 94 : 58} rx="9" />
              {isFuture ? (
                <>
                  <text x="12" y="18" className="dim">{fmtDate(m.fut[hover - m.vis])} · forecast</text>
                  <text x="12" y="38">Middle: {fmtPrice(fan!.q50[hover - m.vis], currency)}</text>
                  <text x="12" y="54" className="dim">90% range</text>
                  <text x="12" y="68" className="dim">{fmtPrice(fan!.q05[hover - m.vis], currency)} to {fmtPrice(fan!.q95[hover - m.vis], currency)}</text>
                </>
              ) : (
                <>
                  <text x="12" y="18" className="dim">{fmtDate(series.dates[hi!])}</text>
                  <text x="12" y="40">{fmtPrice(series.close[hi!], currency)}  {hi! > 0 ? fmtPct(series.close[hi!] / series.close[hi! - 1] - 1, 2) : ''}</text>
                  {candles && (
                    <>
                      <text x="12" y="58" className="dim">O {fmtPrice(series.open![hi!], currency)}  H {fmtPrice(series.high![hi!], currency)}</text>
                      <text x="12" y="74" className="dim">L {fmtPrice(series.low![hi!], currency)}  C {fmtPrice(series.close[hi!], currency)}</text>
                    </>
                  )}
                </>
              )}
            </g>
          </g>
        )}
        <rect x={M.l} y={M.t} width={m.plotW} height={m.plotH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
    </div>
  )
}

export const LINE_COLORS = ['#22d3ee', '#a78bfa', '#a3e635', '#fb7185', '#fbbf24']

/** Several stocks rebased to 100 on a shared set of dates. */
export function CompareChart({ dates, lines }: { dates: number[]; lines: Array<{ label: string; values: number[] }> }) {
  const { ref, width } = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const h = 300
  const n = dates.length
  const all = lines.flatMap((l) => l.values)
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const pad = (hi - lo) * 0.06 || 1
  const plotW = width - M.l - M.r
  const plotH = h - M.t - M.b
  const x = (i: number) => M.l + (n <= 1 ? 0 : (i / (n - 1)) * plotW)
  const y = (v: number) => M.t + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * plotH
  const ticks = niceTicks(lo - pad, hi + pad)
  const xt = Array.from({ length: 5 }, (_, i) => Math.round((i / 4) * (n - 1)))
  const tipW = 168
  const hx = hover === null ? 0 : x(hover)
  const tipX = hx > width / 2 ? hx - tipW - 12 : hx + 12
  return (
    <div ref={ref} className="ws-pc" data-testid="compare-chart">
      <svg width={width} height={h} role="img" aria-label="Relative performance chart">
        {ticks.map((v) => (
          <g key={v}>
            <line className="pc-grid" x1={M.l} x2={width - M.r} y1={y(v)} y2={y(v)} />
            <text className="pc-axis" x={width - M.r + 6} y={y(v) + 3}>{v.toFixed(0)}</text>
          </g>
        ))}
        {xt.map((i, j) => (
          <text key={i} className="pc-axis" x={x(i)} y={h - 6} textAnchor={j === 0 ? 'start' : j === 4 ? 'end' : 'middle'}>{axisLabel(dates[i], (dates[n - 1] - dates[0]) / 86_400_000)}</text>
        ))}
        <line className="pc-grid base" x1={M.l} x2={width - M.r} y1={y(100)} y2={y(100)} />
        {lines.map((l, k) => (
          <path key={l.label} className="pc-multi" stroke={LINE_COLORS[k % LINE_COLORS.length]} strokeDasharray={k >= 3 ? '5 4' : undefined} d={l.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')} />
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line className="pc-cross" x1={hx} x2={hx} y1={M.t} y2={M.t + plotH} />
            <g transform={`translate(${tipX} ${M.t + 6})`} className="pc-tip">
              <rect width={tipW} height={26 + lines.length * 17} rx="9" />
              <text x="12" y="18" className="dim">{fmtDate(dates[hover])}</text>
              {lines.map((l, k) => <text key={l.label} x="12" y={36 + k * 17} fill={LINE_COLORS[k % LINE_COLORS.length]}>{l.label}  {l.values[hover].toFixed(1)}</text>)}
            </g>
          </g>
        )}
        <rect x={M.l} y={M.t} width={plotW} height={plotH} fill="transparent" onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))) }} onPointerLeave={() => setHover(null)} />
      </svg>
    </div>
  )
}
