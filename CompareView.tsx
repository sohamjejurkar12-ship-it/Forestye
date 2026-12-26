import { useMemo, useState } from 'react'
import { isError, useAnalyses, useStore } from '../lib/store'
import type { Analysis } from '../lib/analysis'
import type { PriceSeries } from '../lib/csv'
import { arrow, fmtPct, fmtPrice, fmtNum, horizonLabel, tone } from '../lib/format'
import { correlation, logReturns } from '../lib/stats'
import { CompareChart, LINE_COLORS } from './PriceChart'
import { EmptyHint, SignalChip, WorkspaceButton, WorkspaceIcon } from './ui'
import { HorizonControl } from './controls'
import type { Navigate } from './types'

const WINDOWS = { '6M': 182, '1Y': 365, '2Y': 730, All: Infinity } as const
type Win = keyof typeof WINDOWS

/** Dates present in every selected stock, with each stock's close on those dates. */
export function alignSeries(list: PriceSeries[]): { dates: number[]; closes: number[][] } {
  if (list.length === 0) return { dates: [], closes: [] }
  const maps = list.map((s) => new Map(s.dates.map((d, i) => [d, s.close[i]])))
  const dates = list[0].dates.filter((d) => maps.every((m) => m.has(d)))
  return { dates, closes: maps.map((m) => dates.map((d) => m.get(d)!)) }
}

type Row = { label: string; get: (a: Analysis) => number | null; fmt: (v: number | null) => string; higherBetter: boolean }

export default function CompareView({ onNavigate }: { onNavigate: Navigate }) {
  const { datasets, compareTickers, toggleCompare, settings } = useStore()
  const analyses = useAnalyses()
  const [win, setWin] = useState<Win>('1Y')
  const [scenario, setScenario] = useState<'Bear' | 'Base' | 'Bull'>('Base')
  const chosen = useMemo(() => compareTickers.map((t) => datasets.find((d) => d.ticker === t)).filter((d): d is PriceSeries => !!d), [compareTickers, datasets])
  const aligned = useMemo(() => alignSeries(chosen), [chosen])

  if (datasets.length < 2) {
    return <div className="ws-analysis-main"><EmptyHint title="Add at least two stocks to compare" text="Comparison lines the stocks up on the same dates and ranks them side by side." action={<WorkspaceButton variant="primary" onClick={() => onNavigate('data')}><WorkspaceIcon name="upload" size={15} />Add stock data</WorkspaceButton>} /></div>
  }

  const cur = settings.currency
  const list = chosen.map((s) => ({ s, a: analyses.get(s.ticker) })).map((x) => ({ ...x, ok: x.a && !isError(x.a) ? (x.a as Analysis) : null }))
  const n = aligned.dates.length
  const cutoff = aligned.dates[n - 1] - WINDOWS[win] * 86_400_000
  const first = Math.max(0, Math.min(aligned.dates.findIndex((d) => d >= cutoff), n - 20))
  const start = win === 'All' ? 0 : first
  const lines = chosen.map((s, k) => ({ label: s.ticker, values: aligned.closes[k].slice(start).map((v) => (v / aligned.closes[k][start]) * 100) }))
  const corr = aligned.closes.map((a) => aligned.closes.map((b) => correlation(logReturns(a), logReturns(b))))

  const rows: Row[] = [
    { label: `Chance of gain (${horizonLabel(settings.horizonMonths)})`, get: (a) => a.forecast.terminal.probUp, fmt: (v) => fmtPct(v, 0, false), higherBetter: true },
    { label: 'Middle outcome', get: (a) => a.forecast.terminal.ret.q50, fmt: (v) => fmtPct(v), higherBetter: true },
    { label: 'Downside, 1 in 20', get: (a) => a.forecast.terminal.ret.q05, fmt: (v) => fmtPct(v), higherBetter: true },
    { label: 'Upside, 1 in 20', get: (a) => a.forecast.terminal.ret.q95, fmt: (v) => fmtPct(v), higherBetter: true },
    { label: 'Return, last year', get: (a) => a.periods.find((p) => p.label === '1Y')?.value ?? null, fmt: (v) => fmtPct(v), higherBetter: true },
    { label: 'Volatility a year', get: (a) => a.risk.annVol, fmt: (v) => fmtPct(v, 0, false), higherBetter: false },
    { label: 'Worst fall', get: (a) => a.risk.maxDrawdown, fmt: (v) => fmtPct(v, 0), higherBetter: true },
    { label: 'Return per unit of risk', get: (a) => a.risk.sharpe, fmt: (v) => fmtNum(v, 2), higherBetter: true },
    { label: 'Signal score', get: (a) => a.signal.score, fmt: (v) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}`), higherBetter: true },
  ]
  const best = (r: Row) => {
    const vals = list.map((x) => (x.ok ? r.get(x.ok) : null))
    const ok = vals.filter((v): v is number => v != null && Number.isFinite(v))
    if (ok.length < 2) return -1
    const target = r.higherBetter ? Math.max(...ok) : Math.min(...ok)
    return vals.findIndex((v) => v === target)
  }
  const q = scenario === 'Bear' ? 'q10' : scenario === 'Bull' ? 'q90' : 'q50'

  return (
    <div className="ws-analysis-main">
      <div className="ws-workspace-actions">
        <div className="ws-breadcrumb"><span>Compare</span><WorkspaceIcon name="chevron" size={13} /><b>{chosen.map((s) => s.ticker).join(' · ')}</b></div>
        <div><HorizonControl /></div>
      </div>
      <div className="ws-chips" role="group" aria-label="Stocks to compare">
        {datasets.map((d) => {
          const on = compareTickers.includes(d.ticker)
          const k = compareTickers.indexOf(d.ticker)
          return <button key={d.ticker} className={on ? 'active' : ''} aria-pressed={on} onClick={() => toggleCompare(d.ticker)}>{on && <i style={{ background: LINE_COLORS[k % LINE_COLORS.length] }} />}{d.ticker}</button>
        })}
        <small>Pick 2 to 5</small>
      </div>
      <section className="ws-panel ws-relative-full">
        <div className="ws-panel-head">
          <div><span className="ws-kicker">REBASED TO 100 · SHARED DATES</span><h2>Relative performance</h2></div>
          <div className="ws-segment">{(Object.keys(WINDOWS) as Win[]).map((w) => <button key={w} className={win === w ? 'active' : ''} onClick={() => setWin(w)}>{w}</button>)}</div>
        </div>
        {n < 30 ? <p className="ws-note">These stocks share only {n} dates, which is too few to chart. Check that the files cover the same period.</p> : <CompareChart dates={aligned.dates.slice(start)} lines={lines} />}
        <div className="ws-legend">{chosen.map((s, k) => <span key={s.ticker}><i style={{ background: LINE_COLORS[k % LINE_COLORS.length] }} />{s.ticker}</span>)}</div>
      </section>
      <section className="ws-compare-grid">
        <article className="ws-panel ws-peer-score">
          <div className="ws-panel-head"><div><span className="ws-kicker">SIDE BY SIDE</span><h2>Scorecard</h2></div></div>
          <div className="ws-cmp" style={{ gridTemplateColumns: `1.4fr repeat(${list.length}, 1fr)` }}>
            <span className="h">Measure</span>{list.map((x) => <span className="h" key={x.s.ticker}>{x.s.ticker}</span>)}
            {rows.map((r) => {
              const b = best(r)
              return [<b key={r.label}>{r.label}</b>, ...list.map((x, i) => <span key={`${r.label}${x.s.ticker}`} className={i === b ? 'best' : ''}>{x.ok ? r.fmt(r.get(x.ok)) : '—'}</span>)]
            })}
            <b>Signal</b>{list.map((x) => <span key={x.s.ticker}>{x.ok ? <SignalChip type={x.ok.signal.label} /> : '—'}</span>)}
          </div>
          <p className="ws-note faint">Highlighted cells are the best of the group on that measure.</p>
        </article>
        <article className="ws-panel ws-scenario-card">
          <div className="ws-panel-head"><div><span className="ws-kicker">SCENARIO</span><h2>{horizonLabel(settings.horizonMonths)} ahead</h2></div></div>
          <div className="ws-scenario-tabs">{(['Bear', 'Base', 'Bull'] as const).map((x) => <button key={x} className={scenario === x ? 'active' : ''} onClick={() => setScenario(x)}>{x}</button>)}</div>
          <div className="ws-scn-list">
            {list.map((x, k) => x.ok && (
              <div key={x.s.ticker}><i style={{ background: LINE_COLORS[k % LINE_COLORS.length] }} /><b>{x.s.ticker}</b><span>{fmtPrice(x.ok.forecast.terminal.price[q], cur)}</span><em className={tone(x.ok.forecast.terminal.ret[q])}>{arrow(x.ok.forecast.terminal.ret[q])} {fmtPct(x.ok.forecast.terminal.ret[q])}</em></div>
            ))}
          </div>
          <p>Bear is the 10th percentile of simulated outcomes, Base the median, Bull the 90th.</p>
        </article>
      </section>
      <section className="ws-panel ws-corr">
        <div className="ws-panel-head"><div><span className="ws-kicker">DIVERSIFICATION</span><h2>How closely the stocks move together</h2></div></div>
        <div className="ws-corr-grid" style={{ gridTemplateColumns: `auto repeat(${list.length}, 1fr)` }}>
          <span />{list.map((x) => <span className="h" key={x.s.ticker}>{x.s.ticker}</span>)}
          {list.map((r, i) => [<span className="h" key={`h${r.s.ticker}`}>{r.s.ticker}</span>, ...list.map((c, j) => {
            const v = corr[i][j]
            const a = Number.isFinite(v) ? Math.min(1, Math.abs(v)) * 0.55 : 0
            return <span key={`${r.s.ticker}-${c.s.ticker}`} className="cell" style={{ background: v >= 0 ? `rgba(34,211,238,${a})` : `rgba(251,113,133,${a})` }}>{Number.isFinite(v) ? v.toFixed(2) : '—'}</span>
          })])}
        </div>
        <p className="ws-note faint">Correlation of bar-to-bar returns over {n} shared dates. Near +1 means they tend to move together; near 0 means they move independently.</p>
      </section>
    </div>
  )
}
