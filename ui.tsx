import { useRef, useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import type { SignalLabel } from '../lib/analysis'

export type WorkspaceIconName =
  | 'grid' | 'chart' | 'compare' | 'database' | 'search' | 'sun' | 'moon' | 'focus' | 'chevron' | 'plus' | 'note'
  | 'flask' | 'sliders' | 'menu' | 'upload' | 'trash' | 'file' | 'check' | 'alert' | 'close'

export const WorkspaceIcon = ({ name, size = 18 }: { name: WorkspaceIconName; size?: number }) => {
  const paths: Record<WorkspaceIconName, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    chart: <><path d="M4 18 9 12l4 3 7-9" /><path d="M4 4v16h17" /></>,
    compare: <><path d="M7 4v16M17 4v16" /><path d="m4 8 3-3 3 3M14 16l3 3 3-3" /></>,
    database: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
    moon: <path d="M21 15.2A9 9 0 1 1 8.8 3 7 7 0 0 0 21 15.2Z" />,
    focus: <path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5" />,
    chevron: <path d="m9 18 6-6-6-6" />,
    plus: <path d="M12 5v14M5 12h14" />,
    note: <><path d="M5 3h14v18H5z" /><path d="M8 8h8M8 12h8" /></>,
    flask: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /><path d="M7.5 16h9" /></>,
    sliders: <><path d="M4 6h6M14 6h6M4 18h10M18 18h2M4 12h2M10 12h10" /><circle cx="12" cy="6" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="16" cy="18" r="2" /></>,
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    upload: <path d="M12 16V4m-4 4 4-4 4 4M5 20h14" />,
    trash: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
    file: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 13h6M9 17h6" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    alert: <><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17.5v.01" /></>,
    close: <path d="m6 6 12 12M18 6 6 18" />,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export const WorkspaceButton = ({ children, variant = 'ghost', className = '', onClick, disabled, title }: {
  children: ReactNode; variant?: 'primary' | 'secondary' | 'ghost'; className?: string; onClick?: () => void; disabled?: boolean; title?: string
}) => (
  <button className={`ws-button ${variant} ${className}`} onClick={onClick} disabled={disabled} title={title}>{children}</button>
)

export const SignalChip = ({ type = 'hold' }: { type?: SignalLabel }) => (
  <span className={`ws-signal-chip ${type}`}><span>{type === 'buy' ? '↗' : type === 'sell' ? '↘' : '—'}</span>{type.toUpperCase()}</span>
)

/** Tiny line chart of real closing prices. */
export const Sparkline = ({ values, purple = false }: { values: number[]; purple?: boolean }) => {
  const v = values.slice(-60)
  const lo = Math.min(...v)
  const hi = Math.max(...v)
  const d = v.map((x, i) => `${i ? 'L' : 'M'}${(2 + (i / Math.max(1, v.length - 1)) * 106).toFixed(1)} ${(30 - ((x - lo) / (hi - lo || 1)) * 26).toFixed(1)}`).join(' ')
  const positive = v[v.length - 1] >= v[0]
  return <svg className="ws-spark" viewBox="0 0 110 34" aria-hidden="true"><path d={d} className={purple ? 'purple' : positive ? 'positive' : 'negative'} /></svg>
}

/** Drag-and-drop or click-to-choose CSV upload. */
export function DropZone({ compact = false }: { compact?: boolean }) {
  const { importFiles, loadDemo, busy } = useStore()
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = (list: FileList | null) => { if (list && list.length) void importFiles(Array.from(list)) }
  return (
    <div
      className={`ws-drop ${over ? 'over' : ''} ${compact ? 'compact' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}
    >
      <span className="ws-drop-icon"><WorkspaceIcon name="upload" size={compact ? 20 : 28} /></span>
      <div>
        <h3>{busy ? 'Reading your files…' : compact ? 'Add or update stock files' : 'Drop your stock files here'}</h3>
        <p>One CSV per stock, with a Date column and a Close (or Price) column. Yahoo Finance, NSE/BSE, Investing.com and Nasdaq exports all work.</p>
      </div>
      <div className="ws-drop-actions">
        <WorkspaceButton variant="primary" disabled={busy} onClick={() => input.current?.click()}><WorkspaceIcon name="file" size={15} />Choose CSV files</WorkspaceButton>
        {!compact && <WorkspaceButton variant="secondary" disabled={busy} onClick={() => void loadDemo()}>Try demo data</WorkspaceButton>}
      </div>
      <input ref={input} type="file" multiple accept=".csv,.txt,text/csv,text/plain" hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} aria-label="Choose stock CSV files" />
    </div>
  )
}

/** Result of the last import: what worked, what did not, and why. */
export function ImportReports() {
  const { reports, dismissReports } = useStore()
  if (!reports.length) return null
  return (
    <div className="ws-reports" role="status">
      <button className="ws-report-close" onClick={dismissReports} aria-label="Dismiss import messages"><WorkspaceIcon name="close" size={14} /></button>
      {reports.map((r, i) => (
        <div key={i} className={`ws-report ${r.ok ? 'ok' : 'bad'}`}>
          <WorkspaceIcon name={r.ok ? 'check' : 'alert'} size={15} />
          <div>
            <b>{r.file}</b>
            <p>{r.message}</p>
            {r.warnings.map((w, j) => <small key={j}>{w}</small>)}
          </div>
        </div>
      ))}
    </div>
  )
}

export const EmptyHint = ({ title, text, action }: { title: string; text: string; action?: ReactNode }) => (
  <div className="ws-empty"><WorkspaceIcon name="database" size={26} /><h3>{title}</h3><p>{text}</p>{action}</div>
)
