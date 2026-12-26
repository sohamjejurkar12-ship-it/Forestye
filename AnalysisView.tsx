import { useState } from 'react'
import { type Analysis } from '../lib/analysis'
import { backtest, describeBacktest, describeSignal, type BacktestResult } from '../lib/backtest'
import type { PriceSeries } from '../lib/csv'
import { arrow, daysBetween, fmtDate, fmtNum, fmtPct, fmtPrice, horizonLabel, tone } from '../lib/format'
import { isError, useAnalyses, useAnalysis, useStore } from '../lib/store'
import { PriceChart, RANGES, type RangeKey } from './PriceChart'
import { EmptyHint, SignalChip, WorkspaceButton, WorkspaceIcon } from './ui'
import { HorizonControl } from './controls'
import type { Navigate } from './types'

type Tab = 'signal' | 'watchlist' | 'check'

function ModelCheck({ series, a }: { series: PriceSeries; a: Analysis }) {
  const { settings } = useStore()
  const [state, setState] = useState<{ key: string; result: BacktestResult } | null>(null)
  const [running, setRunning] = useState(false)
  const key = `${series.ticker}|${series.close.length}|${series.dates[series.dates.length - 1]}|${a.horizonBars}|${settings.method}`
  const run = () => {
    setRunning(true)
    window.setTimeout(() => {
      setState({ key, result: backtest(series.close, { horizon: a.horizonBars, periodsPerYear: series.periodsPerYear, method: settings.method }) })
      setRunning(false)
    }, 30)
  }
  const bt = state?.key === key ? state.result : null
  const verdict = bt ? describeBacktest(bt) : null
  const sig = bt ? describeSignal(bt) : null
  const { model } = a.forecast
  return (
    <div className="ws-check">
      <section className="ws-side-section">
        <div className="ws-side-title"><h3>Test this method on {series.ticker}</h3></div>
        <p className="ws-note">Walks back through your history. At each past date the model sees only earlier prices, forecasts {horizonLabel(a.horizonMonths)} ahead, then is scored against what really happened.</p>
        <WorkspaceButton variant="primary" onClick={run} disabled={running}><WorkspaceIcon name="flask" size={15} />{running ? 'Testing…' : bt ? 'Run again' : 'Run model check'}</WorkspaceButton>
      </section>
      {bt && verdict && sig && (
        <>
          <section className={`ws-callout ${verdict.calibration}`}><b>{verdict.calibration === 'good' ? 'Ranges look trustworthy' : verdict.calibration === 'unknown' ? 'Not conclusive' : 'Use the ranges with care'}</b><p>{verdict.headline}</p></section>
          {bt.ok && (
            <>
              <div className="ws-metric-grid">
                <div><span>Windows tested</span><strong>{bt.origins}</strong></div>
                <div><span>Inside 90% range</span><strong>{fmtPct(bt.coverage90, 0, false)}</strong><small>aim: 90%</small></div>
                <div><span>Inside 50% range</span><strong>{fmtPct(bt.coverage50, 0, false)}</strong><small>aim: 50%</small></div>
                <div><span>Direction right</span><strong>{fmtPct(bt.directionHit, 0, false)}</strong><small>{fmtPct(bt.baseUpRate, 0, false)} of windows rose</small></div>
              </div>
              <p className="ws-note">{bt.skill > 0.02 ? `The middle forecast beat "no change" by ${fmtPct(bt.skill, 0, false)} on average error.` : 'The middle forecast was no better than assuming "no change". That is normal: prices are very hard to predict, and the useful part is the range.'}</p>
              <section className="ws-side-section">
                <div className="ws-side-title"><h3>Signal track record</h3></div>
                <div className="ws-bucket head"><span>Signal</span><span>Windows</span><span>Later return</span><span>Rose</span></div>
                {(['buy', 'hold', 'sell'] as const).map((k) => (
                  <div className="ws-bucket" key={k}><span><SignalChip type={k} /></span><span>{bt.signals[k].n}</span><span className={tone(bt.signals[k].avgReturn)}>{fmtPct(bt.signals[k].avgReturn)}</span><span>{fmtPct(bt.signals[k].hitRate, 0, false)}</span></div>
                ))}
                <p className="ws-note">{sig.headline}</p>
              </section>
              <p className="ws-note faint">Test windows overlap, so treat percentages as a guide rather than a precise measurement.</p>
            </>
          )}
        </>
      )}
      <section className="ws-side-section">
        <div className="ws-side-title"><h3>Model inputs</h3></div>
        <div className="ws-kv"><span>Price changes used</span><b>{model.observations}</b></div>
        <div className="ws-kv"><span>Past average drift</span><b>{fmtPct(model.muHistAnnual, 1)} a year</b></div>
        <div className="ws-kv"><span>Drift used</span><b>{fmtPct(model.muUsedAnnual, 1)} a year</b></div>
        <div className="ws-kv"><span>Trust in past drift</span><b>{fmtPct(model.kappa, 0, false)}</b></div>
        <div className="ws-kv"><span>Long-run volatility</span><b>{fmtPct(model.sigmaLongAnnual, 1, false)}</b></div>
        <div className="ws-kv"><span>Volatility now</span><b>{fmtPct(model.sigmaNowAnnual, 1, false)}</b></div>
        <div className="ws-kv"><span>Simulated paths</span><b>{a.forecast.paths.toLocaleString()}</b></div>
      </section>
    </div>
  )
}

function RightPanel({ series, a, onNavigate }: { series: PriceSeries; a: Analysis; onNavigate: Navigate }) {
  const { datasets, settings, select, toggleCompare, compareTickers } = useStore()
  const analyses = useAnalyses()
  const [tab, setTab] = useState<Tab>('signal')
  const [scenario, setScenario] = useState<'Bear' | 'Base' | 'Bull'>('Base')
  const cur = settings.currency
  const t = a.forecast.terminal
  const lo = Math.min(t.ret.q05, 0)
  const hi = Math.max(t.ret.q95, 0)
  const span = hi - lo || 1
  const pos = (v: number) => `${((v - lo) / span) * 100}%`
  const sc = scenario === 'Bear' ? 'q10' : scenario === 'Bull' ? 'q90' : 'q50'
  const better = datasets
    .filter((d) => d.ticker !== series.ticker)
    .map((d) => ({ d, an: analyses.get(d.ticker) }))
    .filter((x): x is { d: PriceSeries; an: Analysis } => !!x.an && !isError(x.an) && x.an.signal.score > a.signal.score)
    .sort((x, y) => y.an.signal.score - x.an.signal.score)
    .slice(0, 2)
  const tabNames: Array<[Tab, string]> = [['signal', 'Signal'], ['watchlist', 'Stocks'], ['check', 'Model check']]
  return (
    <aside className="ws-right-panel">
      <div className="ws-right-tabs">{tabNames.map(([k, label]) => <button className={tab === k ? 'active' : ''} onClick={() => setTab(k)} key={k}>{label}</button>)}</div>
      {tab === 'signal' && (
        <div className="ws-signal-content">
          <section className="ws-signal-card">
            <div className="ws-card-label"><span>FORESTYE SIGNAL</span><SignalChip type={a.signal.label} /></div>
            <div className="ws-probability">
              <div className="ws-prob-ring" style={{ background: `conic-gradient(var(--ws-cyan), var(--ws-purple) ${t.probUp * 100}%, var(--ws-faint) 0)` }}><span><strong>{fmtPct(t.probUp, 0, false)}</strong><small>CHANCE OF GAIN</small></span></div>
              <div><h3>Chance the price is higher in {horizonLabel(a.horizonMonths)}</h3><p>Share of {a.forecast.paths.toLocaleString()} simulated paths ending above {fmtPrice(a.last, cur)}</p></div>
            </div>
            <div className="ws-range-label"><span>Likely range (middle 90%)</span><strong>{fmtPct(t.ret.q05, 0)} <i>to</i> {fmtPct(t.ret.q95, 0)}</strong></div>
            <div className="ws-range"><i style={{ left: pos(t.ret.q05), width: `${((t.ret.q95 - t.ret.q05) / span) * 100}%` }} /><b style={{ left: pos(t.ret.q50) }} /></div>
            <div className="range-ends"><span>{fmtPct(lo, 0)}</span><span>middle {fmtPct(t.ret.q50, 1)}</span><span>{fmtPct(hi, 0)}</span></div>
            <div className="ws-range-label"><span>Price range</span><strong>{fmtPrice(t.price.q05, cur)} <i>to</i> {fmtPrice(t.price.q95, cur)}</strong></div>
          </section>
          <section className="ws-side-section">
            <div className="ws-side-title"><h3>Why this signal</h3><button onClick={() => setTab('check')}>Test it</button></div>
            {a.signal.factors.map((f) => (
              <div className="ws-driver" key={f.id} title={f.detail}>
                <span className={tone(f.value)}>{arrow(f.value)}</span>
                <div><b>{f.name}</b><i><em style={{ width: `${Math.round(Math.abs(f.value) * 100)}%` }} /></i><small>{f.detail}</small></div>
                <strong>{f.contribution >= 0 ? '+' : ''}{f.contribution.toFixed(2)}</strong>
              </div>
            ))}
            <p className="ws-note">Score {a.signal.score >= 0 ? '+' : ''}{a.signal.score.toFixed(2)}. Above +0.20 is Buy, below −0.20 is Sell.</p>
          </section>
          <section className="ws-side-section">
            <div className="ws-side-title"><h3>Risk snapshot</h3></div>
            <div className="ws-risk-chips">
              <span>Volatility now <b>{fmtPct(a.risk.ewmaAnnVol, 0, false)}</b></span>
              <span>Max drawdown <b>{fmtPct(a.risk.maxDrawdown, 0)}</b></span>
              <span>1-bar loss, 1 in 20 <b>{fmtPct(-a.risk.var95, 1)}</b></span>
              <span>Chance of a 10% dip <b>{fmtPct(t.probDrawdown10, 0, false)}</b></span>
              <span>Average of worst 5% <b>{fmtPct(t.cvar5, 0)}</b></span>
            </div>
          </section>
          <section className="ws-alternatives">
            <div className="ws-side-title"><h3>Consider instead</h3><span>{better.length ? `${better.length} higher score` : ''}</span></div>
            {better.length === 0 && <p className="ws-note">{datasets.length < 2 ? 'Add another stock to compare scores.' : 'No other loaded stock has a higher signal score.'}</p>}
            {better.map(({ d, an }) => (
              <div className="ws-alt" key={d.ticker}><span><b>{d.ticker}</b><small>Score {an.signal.score.toFixed(2)} · {fmtPct(an.forecast.terminal.probUp, 0, false)} chance of gain</small></span><strong>{an.signal.label.toUpperCase()}</strong><button onClick={() => { select(series.ticker); if (!compareTickers.includes(d.ticker)) toggleCompare(d.ticker); onNavigate('compare') }}>Compare</button></div>
            ))}
          </section>
          <section className="ws-side-section ws-scenario-control">
            <div className="ws-side-title"><h3>Scenario</h3><strong>{scenario}</strong></div>
            <div className="ws-scenario-tabs">{(['Bear', 'Base', 'Bull'] as const).map((x) => <button key={x} className={scenario === x ? 'active' : ''} onClick={() => setScenario(x)}>{x}</button>)}</div>
            <div className="scenario-output"><span>{series.ticker} in {horizonLabel(a.horizonMonths)}</span><b>{fmtPrice(t.price[sc], cur)} ({fmtPct(t.ret[sc], 1)})</b></div>
            <p className="ws-note faint">Bear is the 10th percentile, Base the median, Bull the 90th.</p>
          </section>
          <p className="ws-disclaimer">Statistical estimate from price history only. Not investment advice.</p>
        </div>
      )}
      {tab === 'watchlist' && (
        <div className="ws-tab-empty">
          <WorkspaceIcon name="chart" size={28} /><h3>Your stocks</h3><p>Switch the stock you are analysing.</p>
          {datasets.map((d) => { const an = analyses.get(d.ticker); const ok = an && !isError(an) ? an : null; return (
            <button className="mini-watch" key={d.ticker} onClick={() => select(d.ticker)}><b>{d.ticker}{d.ticker === series.ticker ? ' ●' : ''}</b><span>{fmtPrice(d.close[d.close.length - 1], cur)}</span><small className={tone(ok?.changePct)}>{ok ? `${arrow(ok.changePct)} ${fmtPct(ok.changePct, 2)}` : '—'}</small></button>
          ) })}
          <WorkspaceButton variant="secondary" onClick={() => onNavigate('data')}><WorkspaceIcon name="plus" />Add stock data</WorkspaceButton>
        </div>
      )}
      {tab === 'check' && <ModelCheck series={series} a={a} />}
    </aside>
  )
}

export default function AnalysisView({ onNavigate }: { onNavigate: Navigate }) {
  const { active, datasets, settings, select } = useStore()
  const [range, setRange] = useState<RangeKey>('1Y')
  const [type, setType] = useState<'Line' | 'Candles'>('Line')
  const [ov, setOv] = useState({ sma50: false, sma200: false, volume: false, forecast: true })
  const [rightOpen, setRightOpen] = useState(true)
  const [focus, setFocus] = useState(false)
  const result = useAnalysis(active)

  if (!active) return <div className="ws-analysis-main"><EmptyHint title="No stock to analyse yet" text="Upload a price file to see its forecast, signal and risk." action={<WorkspaceButton variant="primary" onClick={() => onNavigate('data')}><WorkspaceIcon name="upload" size={15} />Add stock data</WorkspaceButton>} /></div>
  if (!result || isError(result)) return <div className="ws-analysis-main"><EmptyHint title={`Could not analyse ${active.ticker}`} text={result && isError(result) ? result.error : 'Unknown error.'} action={<WorkspaceButton onClick={() => onNavigate('data')}>Check the data</WorkspaceButton>} /></div>

  const a = result
  const cur = settings.currency
  const age = daysBetween(a.asOf, Date.now())
  const hasOhlc = !!active.open
  const demo = active.source.startsWith('DEMO-')
  const toggle = (k: keyof typeof ov) => setOv((o) => ({ ...o, [k]: !o[k] }))
  const tech: Array<[string, string, string, string]> = [
    ['Volatility, annualised', fmtPct(a.risk.annVol, 1, false), '', `Right now ${fmtPct(a.risk.ewmaAnnVol, 1, false)}`],
    ['Max drawdown', fmtPct(a.risk.maxDrawdown, 1), 'loss', `Now ${fmtPct(a.risk.currentDrawdown, 1)} from the peak`],
    ['RSI (14)', fmtNum(a.tech.rsi14, 0), '', a.tech.rsi14 > 70 ? 'Stretched upward' : a.tech.rsi14 < 30 ? 'Stretched downward' : 'Neutral zone'],
    ['Recent trend', `${fmtPct(a.tech.trendSlopeAnnual, 0)} / yr`, tone(a.tech.trendSlopeAnnual), `Fit R² ${fmtNum(a.tech.trendR2, 2)}, last 6 months`],
    ['Vs 50-bar average', Number.isFinite(a.tech.sma50) ? fmtPct(a.last / a.tech.sma50 - 1) : '—', tone(a.last / a.tech.sma50 - 1), Number.isFinite(a.tech.sma200) ? `Vs 200-bar ${fmtPct(a.last / a.tech.sma200 - 1)}` : 'Needs 200 bars for the long average'],
    ['Return per unit of risk', fmtNum(a.risk.sharpe, 2), tone(a.risk.sharpe), `Average yearly gain ${fmtPct(a.risk.cagr, 1)} · no risk-free rate`],
  ]

  return (
    <div className={`ws-analysis-layout ${rightOpen && !focus ? 'with-side' : ''}`}>
      <main className="ws-analysis-main">
        <div className="ws-workspace-actions">
          <div className="ws-breadcrumb"><span>Analyse</span><WorkspaceIcon name="chevron" size={13} />
            <select className="ws-select inline" value={active.ticker} onChange={(e) => select(e.target.value)} aria-label="Stock to analyse">{datasets.map((d) => <option key={d.ticker}>{d.ticker}</option>)}</select>
          </div>
          <div>
            <HorizonControl />
            <WorkspaceButton onClick={() => setFocus(!focus)} className={focus ? 'active' : ''}><WorkspaceIcon name="focus" size={15} />{focus ? 'Exit focus' : 'Focus mode'}</WorkspaceButton>
            <WorkspaceButton onClick={() => setRightOpen(!rightOpen)}>{rightOpen ? 'Hide signal' : 'Show signal'}</WorkspaceButton>
          </div>
        </div>
        <div className="ws-analysis-header">
          <div className="ws-company"><span className="ws-ticker-logo">{active.ticker[0]}</span><div><div><b>{active.ticker}</b><span>YOUR DATA</span></div><p>{active.source}{demo ? ' · synthetic demo, not a real stock' : ''}</p></div></div>
          <div className="ws-price"><strong>{fmtPrice(a.last, cur)}</strong><span className={tone(a.change)}>{arrow(a.change)} {a.change >= 0 ? '+' : ''}{fmtPrice(a.change, cur)} ({fmtPct(a.changePct, 2)})</span></div>
          <div className="ws-update"><span>As of {fmtDate(a.asOf)}</span><small>{active.close.length} bars from {fmtDate(active.dates[0])}</small></div>
          <SignalChip type={a.signal.label} />
        </div>
        {age > 7 && <div className="ws-stale">The latest price in this file is {age} days old, so the forecast starts from {fmtDate(a.asOf)}. <button onClick={() => onNavigate('data')}>Update data</button></div>}
        <section className="ws-panel ws-chart-panel">
          <div className="ws-chart-toolbar">
            <div className="ws-timeframes">{RANGES.map((x) => <button key={x} className={range === x ? 'active' : ''} onClick={() => setRange(x)}>{x}</button>)}</div>
            <div className="ws-chart-actions"><div className="ws-segment">
              <button className={type === 'Line' ? 'active' : ''} onClick={() => setType('Line')}>Line</button>
              <button className={type === 'Candles' ? 'active' : ''} disabled={!hasOhlc} title={hasOhlc ? '' : 'This file has no open/high/low columns'} onClick={() => setType('Candles')}>Candles</button>
            </div></div>
          </div>
          <div className="ws-overlays">
            {([['sma50', '50-bar average', true], ['sma200', '200-bar average', true], ['volume', 'Volume', !!active.volume], ['forecast', 'Forecast', true]] as const).map(([k, label, enabled]) => (
              <button key={k} className={ov[k] ? 'active' : ''} disabled={!enabled} title={enabled ? '' : 'This file has no volume column'} onClick={() => toggle(k)}><i />{label}</button>
            ))}
          </div>
          <PriceChart series={active} range={range} type={type} sma50={ov.sma50} sma200={ov.sma200} volume={ov.volume} fan={ov.forecast ? a.forecast.fan : null} currency={cur} />
          {ov.forecast && <p className="ws-chart-note"><i className="band90" />90% of simulated outcomes <i className="band50" />50% <i className="med" />middle path. Next {a.horizonBars} bars ({horizonLabel(a.horizonMonths)}). A range of outcomes, not a price target.</p>}
        </section>
        <section className="ws-performance">
          {a.periods.map((p) => (
            <article className={p.value == null ? '' : p.value >= 0 ? 'positive' : 'negative'} key={p.label}>
              <span>{p.label}</span><strong>{p.value == null ? '—' : `${arrow(p.value)} ${fmtPct(p.value)}`}</strong><small>{p.value == null ? 'Not enough history' : p.value >= 0 ? 'GAIN' : 'LOSS'}</small>
            </article>
          ))}
        </section>
        <section className="ws-fundamentals">
          <div className="ws-section-heading"><div><span className="ws-kicker">FROM YOUR PRICE HISTORY</span><h2>Technical snapshot</h2></div></div>
          <div>{tech.map(([label, value, cls, note]) => <article className="ws-panel" key={label}><span>{label}</span><strong className={cls}>{value}</strong><small>{note}</small></article>)}</div>
        </section>
      </main>
      {rightOpen && !focus && <RightPanel series={active} a={a} onNavigate={onNavigate} />}
    </div>
  )
}

