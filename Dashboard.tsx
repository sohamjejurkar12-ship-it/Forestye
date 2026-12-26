import { isError, useAnalyses, useStore } from '../lib/store'
import type { Analysis } from '../lib/analysis'
import { arrow, daysBetween, fmtDate, fmtPct, fmtPrice, horizonLabel, tone } from '../lib/format'
import { DropZone, ImportReports, SignalChip, Sparkline, WorkspaceButton, WorkspaceIcon } from './ui'
import { HorizonControl, MethodControl } from './controls'
import type { Navigate } from './types'

function Welcome() {
  return (
    <div className="ws-dashboard">
      <section className="ws-greeting"><div><span className="ws-kicker">WELCOME</span><h1>Add your stock data to begin.</h1><p>Forestye forecasts a range of likely outcomes for each stock you upload. Everything is calculated on this computer.</p></div></section>
      <ImportReports />
      <DropZone />
      <section className="ws-steps">
        {[
          ['Download prices', 'On Yahoo Finance, NSE India or Investing.com open a stock, choose Historical Data and download the CSV. Two or more years works best.'],
          ['Drop the files here', 'Add one file per stock. Dates and prices are detected automatically, in most common formats.'],
          ['Read the ranges', 'Open Analyse for the forecast fan, signal and a check of how the model has performed on that stock.'],
        ].map(([t, p], i) => (
          <article className="ws-panel" key={t}><b>{i + 1}</b><h3>{t}</h3><p>{p}</p></article>
        ))}
      </section>
    </div>
  )
}

export default function Dashboard({ onNavigate }: { onNavigate: Navigate }) {
  const { datasets, settings, select } = useStore()
  const analyses = useAnalyses()
  if (!datasets.length) return <Welcome />
  const cur = settings.currency
  const rows = datasets.map((d) => ({ d, a: analyses.get(d.ticker) })).map((r) => ({ ...r, ok: r.a && !isError(r.a) ? (r.a as Analysis) : null }))
  const open = (t: string, view: 'analyse' | 'compare' = 'analyse') => { select(t); onNavigate(view) }
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()
  const ret3m = (a: Analysis) => a.periods.find((p) => p.label === '3M')?.value ?? null
  const momentum = rows.filter((r) => r.ok).sort((x, y) => (ret3m(y.ok!) ?? -Infinity) - (ret3m(x.ok!) ?? -Infinity)).slice(0, 4)
  const risk = rows.filter((r) => r.ok).sort((x, y) => y.ok!.risk.annVol - x.ok!.risk.annVol).slice(0, 4)

  return (
    <div className="ws-dashboard">
      <section className="ws-greeting">
        <div><span className="ws-kicker">{today}</span><h1>Your workspace</h1><p>{datasets.length} stock{datasets.length === 1 ? '' : 's'} loaded. Forecasts look {horizonLabel(settings.horizonMonths)} ahead and are calculated on this computer.</p></div>
        <HorizonControl />
      </section>
      <ImportReports />
      <section className="ws-index-grid">
        {rows.slice(0, 4).map(({ d, ok }) => (
          <article className="ws-index-card" key={d.ticker}>
            <div>
              <span>{d.ticker}</span>
              <strong>{fmtPrice(d.close[d.close.length - 1], cur)}</strong>
              {ok && <small className={tone(ok.changePct)}>{arrow(ok.changePct)} {fmtPct(ok.changePct, 2)} latest bar</small>}
            </div>
            <Sparkline values={d.close} purple={rows.indexOf(rows.find((r) => r.d === d)!) % 2 === 1} />
          </article>
        ))}
      </section>
      <section className="ws-dashboard-grid">
        <article className="ws-panel ws-watch-signals">
          <div className="ws-panel-head"><div><span className="ws-kicker">YOUR STOCKS</span><h2>Signals at a glance</h2></div><WorkspaceButton onClick={() => onNavigate('data')}><WorkspaceIcon name="plus" size={14} />Add data</WorkspaceButton></div>
          <div className="ws-table-head"><span>Stock</span><span>Last</span><span>Latest bar</span><span>Signal</span><span>Chance of gain</span></div>
          {rows.map(({ d, ok, a }) => (
            <button className="ws-table-row" key={d.ticker} onClick={() => open(d.ticker)}>
              <span><b>{d.ticker}</b><small>{d.source}</small></span>
              <strong>{fmtPrice(d.close[d.close.length - 1], cur)}</strong>
              {ok ? <span className={tone(ok.changePct)}>{arrow(ok.changePct)} {fmtPct(ok.changePct, 2)}</span> : <span>—</span>}
              {ok ? <SignalChip type={ok.signal.label} /> : <span className="loss" title={a && isError(a) ? a.error : ''}>Error</span>}
              <em>{ok ? fmtPct(ok.forecast.terminal.probUp, 0, false) : '—'}</em>
            </button>
          ))}
        </article>
        <article className="ws-panel ws-movers">
          <div className="ws-panel-head"><div><span className="ws-kicker">MOMENTUM</span><h2>Best 3-month return</h2></div></div>
          {momentum.map((r, i) => { const v = ret3m(r.ok!); return (
            <div className="ws-mover" key={r.d.ticker}><b>{i + 1}</b><span><strong>{r.d.ticker}</strong><small>{r.d.source}</small></span><em className={tone(v)}>{arrow(v)} {fmtPct(v)}</em></div>
          ) })}
        </article>
        <article className="ws-panel ws-feed">
          <div className="ws-panel-head"><div><span className="ws-kicker">RISK</span><h2>Most volatile</h2></div></div>
          {risk.map((r) => (
            <div className="ws-feed-row" key={r.d.ticker}><span className="feed-dot" /><b>{r.d.ticker}</b><strong>{fmtPct(r.ok!.risk.annVol, 0, false)} a year</strong><small>Worst fall {fmtPct(r.ok!.risk.maxDrawdown, 0)} · now {fmtPct(r.ok!.risk.currentDrawdown, 0)} from peak</small></div>
          ))}
        </article>
        <article className="ws-panel ws-earnings">
          <div className="ws-panel-head"><div><span className="ws-kicker">YOUR FILES</span><h2>How current is the data</h2></div></div>
          {rows.map(({ d }) => { const age = daysBetween(d.dates[d.dates.length - 1], Date.now()); return (
            <div className="ws-earning" key={d.ticker}><b>{d.ticker}</b><span>{fmtDate(d.dates[d.dates.length - 1])}</span><small className={age > 7 ? 'loss' : ''}>{age <= 0 ? 'Today' : `${age} day${age === 1 ? '' : 's'} old`}</small></div>
          ) })}
        </article>
        <article className="ws-panel ws-quick-scenario">
          <div className="ws-panel-head"><div><span className="ws-kicker">FORECAST SETTINGS</span><h2>How the ranges are built</h2></div><WorkspaceIcon name="sliders" /></div>
          <MethodControl />
          <p className="ws-note">Both methods simulate thousands of possible price paths from your history. The historical method reuses real past shocks, so it captures fat tails.</p>
        </article>
        <article className="ws-panel ws-news-strip">
          <div className="ws-panel-head"><div><span className="ws-kicker">READ THIS FIRST</span><h2>What these numbers can and cannot tell you</h2></div></div>
          <div className="news-items">
            {['Ranges describe how much a price tends to move, not where it will go.', 'The Model check on each stock shows how the same method performed on that stock in the past.', 'Forecasts use price history only. Earnings, news and the economy are not included.'].map((x, i) => (
              <button key={x} onClick={() => onNavigate('analyse')}><span>{i + 1}</span><b>{x}</b></button>
            ))}
          </div>
        </article>
      </section>
    </div>
  )
}
