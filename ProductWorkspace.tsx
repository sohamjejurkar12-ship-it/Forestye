import { useEffect, useRef, useState } from 'react'
import './workspace.css'
import { fmtDate } from './lib/format'
import { useStore } from './lib/store'
import AnalysisView from './workspace/AnalysisView'
import CompareView from './workspace/CompareView'
import Dashboard from './workspace/Dashboard'
import DataView from './workspace/DataView'
import MLLab from './workspace/MLLab'
import type { ProductView } from './workspace/types'
import { WorkspaceButton, WorkspaceIcon, type WorkspaceIconName } from './workspace/ui'

export type { ProductView } from './workspace/types'

const navItems: Array<[ProductView, WorkspaceIconName, string]> = [
  ['dashboard', 'grid', 'Dashboard'], ['analyse', 'chart', 'Analyse'], ['compare', 'compare', 'Compare'], ['data', 'database', 'Data'], ['ml-lab', 'flask', 'ML Lab'],
]

function Topbar({ theme, setTheme, onNavigate }: { theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void; onNavigate: (v: ProductView) => void }) {
  const { datasets, select } = useStore()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const go = (value: string) => {
    const hit = datasets.find((d) => d.ticker.toLowerCase() === value.trim().toLowerCase())
    if (hit) { select(hit.ticker); onNavigate('analyse'); if (input.current) input.current.value = ''; input.current?.blur() }
  }
  return (
    <header className="ws-topbar">
      <button className="ws-brand" onClick={() => onNavigate('dashboard')} aria-label="Forestye dashboard"><span><i /><i /><i /></span><b>FORESTYE</b></button>
      <label className="ws-search">
        <WorkspaceIcon name="search" />
        <input ref={input} list="ws-tickers" placeholder="Jump to a ticker" aria-label="Jump to a ticker" onChange={(e) => go(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go((e.target as HTMLInputElement).value) }} />
        <kbd>Ctrl K</kbd>
        <datalist id="ws-tickers">{datasets.map((d) => <option key={d.ticker} value={d.ticker} />)}</datalist>
      </label>
      <nav className="ws-topnav">{navItems.map(([id, , label]) => <button key={id} onClick={() => onNavigate(id)}>{label}</button>)}</nav>
      <div className="ws-top-actions">
        <span className="ws-market"><i /> Runs on this computer</span>
        <button className="ws-icon-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme"><WorkspaceIcon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
        <WorkspaceButton variant="primary" onClick={() => onNavigate('data')}><WorkspaceIcon name="upload" size={14} />Add data</WorkspaceButton>
      </div>
    </header>
  )
}

function LeftRail({ view, onNavigate }: { view: ProductView; onNavigate: (v: ProductView) => void }) {
  return (
    <aside className="ws-rail">
      {navItems.map(([id, icon, label]) => <button key={id} className={view === id ? 'active' : ''} onClick={() => onNavigate(id)}><WorkspaceIcon name={icon} /><span>{label}</span></button>)}
    </aside>
  )
}

function BottomDock() {
  const { active, notes, setNote } = useStore()
  const [open, setOpen] = useState(false)
  return (
    <div className={`ws-bottom-dock ${open ? 'open' : ''}`}>
      <div className="dock-drawer">
        <span className="ws-kicker">NOTES{active ? ` · ${active.ticker}` : ''}</span>
        <textarea placeholder={active ? `Add a note about ${active.ticker}...` : 'Load a stock to take notes.'} disabled={!active} value={active ? notes[active.ticker] ?? '' : ''} onChange={(e) => active && setNote(active.ticker, e.target.value)} />
        <small>Saved on this computer</small>
      </div>
      <div className="dock-bar">
        <button onClick={() => setOpen(!open)}><WorkspaceIcon name="note" />Notes</button>
        <button className="dock-expand" onClick={() => setOpen(!open)} aria-label={open ? 'Close notes' : 'Open notes'}><WorkspaceIcon name="chevron" /></button>
      </div>
    </div>
  )
}

export default function ProductWorkspace({ view, onNavigate }: { view: ProductView; onNavigate: (view: ProductView) => void }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const { datasets, saveError } = useStore()
  const latest = datasets.length ? Math.max(...datasets.map((d) => d.dates[d.dates.length - 1])) : null
  return (
    <div className={`product-workspace ${theme}`}>
      <Topbar theme={theme} setTheme={setTheme} onNavigate={onNavigate} />
      <LeftRail view={view} onNavigate={onNavigate} />
      <div className="ws-content">
        {saveError && view !== 'data' && <div className="ws-stale ws-global-stale">{saveError}</div>}
        {view === 'dashboard' ? <Dashboard onNavigate={onNavigate} /> : view === 'analyse' ? <AnalysisView onNavigate={onNavigate} /> : view === 'compare' ? <CompareView onNavigate={onNavigate} /> : view === 'data' ? <DataView /> : <MLLab />}
      </div>
      <BottomDock />
      <footer className="ws-footer"><span>{view === 'ml-lab' ? 'Experimental ML research. Not investment advice.' : 'Not investment advice. Statistical estimates from price history only.'}</span><span>{latest ? `Latest data ${fmtDate(latest)} · ` : ''}Source: your uploaded files · Calculated on this computer</span></footer>
      <nav className="ws-mobile-nav">{navItems.map(([id, icon, label]) => <button key={id} className={view === id ? 'active' : ''} onClick={() => onNavigate(id)}><WorkspaceIcon name={icon} /><span>{label}</span></button>)}</nav>
    </div>
  )
}
