import { useState } from 'react'
import { useStore } from '../lib/store'
import { CurrencySelect, HorizonControl, MethodControl } from './controls'
import { fmtDate } from '../lib/format'
import { DropZone, ImportReports, WorkspaceButton, WorkspaceIcon } from './ui'

const freq = (ppy: number) => (ppy >= 200 ? 'Daily' : ppy >= 40 ? 'Weekly' : 'Monthly')

function DatasetRow({ ticker }: { ticker: string }) {
  const { datasets, rename, remove } = useStore()
  const d = datasets.find((x) => x.ticker === ticker)!
  const [err, setErr] = useState<string | null>(null)
  const commit = (v: string) => setErr(rename(ticker, v))
  return (
    <div className="ws-data-row">
      <span className="name">
        <input defaultValue={d.ticker} aria-label={`Ticker for ${d.source}`} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        {err && <small className="loss">{err}</small>}
      </span>
      <span title={d.source}>{d.source}{d.source.startsWith('DEMO-') && <em className="tag">synthetic</em>}</span>
      <span>{d.close.length.toLocaleString()}</span>
      <span>{fmtDate(d.dates[0])} to {fmtDate(d.dates[d.dates.length - 1])}</span>
      <span>{freq(d.periodsPerYear)}</span>
      <span>{d.closeColumn}</span>
      <button className="ws-icon-button" onClick={() => remove(ticker)} aria-label={`Remove ${ticker}`} title="Remove"><WorkspaceIcon name="trash" size={15} /></button>
    </div>
  )
}

export default function DataView() {
  const { datasets, clear, saveError } = useStore()
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="ws-dashboard">
      <section className="ws-greeting"><div><span className="ws-kicker">YOUR DATA</span><h1>Stock files</h1><p>Files are read in your browser and saved on this computer only. Upload a newer file for the same stock to update it.</p></div></section>
      {saveError && <div className="ws-stale">{saveError}</div>}
      <ImportReports />
      <DropZone compact={datasets.length > 0} />
      {datasets.length > 0 && (
        <article className="ws-panel ws-data-panel">
          <div className="ws-panel-head"><div><span className="ws-kicker">LOADED</span><h2>{datasets.length} stock{datasets.length === 1 ? '' : 's'}</h2></div>
            {confirm
              ? <div className="ws-confirm"><span>Remove all data?</span><WorkspaceButton onClick={() => { clear(); setConfirm(false) }} className="danger">Yes, remove</WorkspaceButton><WorkspaceButton onClick={() => setConfirm(false)}>Cancel</WorkspaceButton></div>
              : <WorkspaceButton onClick={() => setConfirm(true)}><WorkspaceIcon name="trash" size={14} />Remove all</WorkspaceButton>}
          </div>
          <div className="ws-data-row head"><span>Ticker</span><span>File</span><span>Bars</span><span>Period</span><span>Frequency</span><span>Price column</span><span /></div>
          {datasets.map((d) => <DatasetRow key={d.ticker} ticker={d.ticker} />)}
        </article>
      )}
      <article className="ws-panel ws-settings">
        <div className="ws-panel-head"><div><span className="ws-kicker">SETTINGS</span><h2>Forecast and display</h2></div><WorkspaceIcon name="sliders" /></div>
        <div className="ws-setting"><div><b>Look ahead</b><p>How far into the future the forecast range reaches.</p></div><HorizonControl label={false} /></div>
        <div className="ws-setting"><div><b>Simulation method</b><p>Historical shocks reuse real past moves and capture sudden jumps. Normal assumes a bell curve.</p></div><MethodControl /></div>
        <div className="ws-setting"><div><b>Currency symbol</b><p>Your files do not say what currency prices are in.</p></div><CurrencySelect /></div>
      </article>
    </div>
  )
}
