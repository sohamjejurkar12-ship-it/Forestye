/**
 * App state: the uploaded stocks, settings and notes. Everything is kept in this browser's
 * localStorage so your data survives a refresh and never leaves your computer.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { analyse, type Analysis } from './analysis'
import { parseStockCsv, uniqueTicker, type PriceSeries } from './csv'
import type { Method } from './forecast'

export interface Settings {
  horizonMonths: 1 | 3 | 6 | 12
  method: Method
  currency: string
}
export interface ImportReport {
  file: string
  ok: boolean
  ticker?: string
  message: string
  warnings: string[]
}

export const DEMO_FILES = ['DEMO-UP', 'DEMO-FLAT', 'DEMO-DOWN', 'DEMO-WILD']
const KEY = 'forestye.local.v1'
const DEFAULT_SETTINGS: Settings = { horizonMonths: 3, method: 'fhs', currency: '' }

interface Persisted {
  datasets: PriceSeries[]
  settings: Settings
  selected: string | null
  compare: string[]
  notes: Record<string, string>
}

function validSeries(s: unknown): s is PriceSeries {
  const x = s as PriceSeries
  return (
    !!x &&
    typeof x.ticker === 'string' &&
    Array.isArray(x.dates) &&
    Array.isArray(x.close) &&
    x.dates.length === x.close.length &&
    x.close.length >= 60 &&
    x.close.every((v) => typeof v === 'number' && v > 0) &&
    typeof x.periodsPerYear === 'number'
  )
}

function loadPersisted(): Partial<Persisted> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const p = JSON.parse(raw) as Partial<Persisted>
    return { ...p, datasets: Array.isArray(p.datasets) ? p.datasets.filter(validSeries) : [] }
  } catch {
    return {}
  }
}

/** File.text() with a FileReader fallback for older browsers. */
const readText = (f: File): Promise<string> =>
  typeof f.text === 'function'
    ? f.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(r.error ?? new Error('Could not read the file.'))
        r.readAsText(f)
      })

const round = (a: number[] | undefined) => a?.map((v) => Math.round(v * 1e6) / 1e6)

export interface Store {
  datasets: PriceSeries[]
  settings: Settings
  active: PriceSeries | null
  compareTickers: string[]
  notes: Record<string, string>
  reports: ImportReport[]
  saveError: string | null
  busy: boolean
  importFiles: (files: File[]) => Promise<void>
  loadDemo: () => Promise<void>
  remove: (ticker: string) => void
  clear: () => void
  rename: (oldTicker: string, next: string) => string | null
  select: (ticker: string) => void
  toggleCompare: (ticker: string) => void
  setSettings: (patch: Partial<Settings>) => void
  setNote: (ticker: string, text: string) => void
  dismissReports: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children, initial, persist = true }: { children: ReactNode; initial?: { datasets: PriceSeries[] }; persist?: boolean }) {
  const [boot] = useState(() => (persist ? loadPersisted() : {}))
  const [datasets, setDatasets] = useState<PriceSeries[]>(() => initial?.datasets ?? boot.datasets ?? [])
  const [settings, setSettingsState] = useState<Settings>({ ...DEFAULT_SETTINGS, ...(boot.settings ?? {}) })
  const [selected, setSelected] = useState<string | null>(boot.selected ?? null)
  const [compare, setCompare] = useState<string[]>(boot.compare ?? [])
  const [notes, setNotes] = useState<Record<string, string>>(boot.notes ?? {})
  const [reports, setReports] = useState<ImportReport[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ref = useRef(datasets)
  ref.current = datasets

  useEffect(() => {
    if (!persist) return
    try {
      const slim = datasets.map((d) => ({ ...d, close: round(d.close)!, open: round(d.open), high: round(d.high), low: round(d.low) }))
      localStorage.setItem(KEY, JSON.stringify({ datasets: slim, settings, selected, compare, notes } satisfies Persisted))
      setSaveError(null)
    } catch {
      setSaveError('Your browser would not save this data (storage may be full). It will be lost when you close the tab.')
    }
  }, [datasets, settings, selected, compare, notes, persist])

  const importTexts = useCallback(async (items: Array<{ name: string; text: string }>) => {
    const next: ImportReport[] = []
    let current = ref.current
    for (const it of items) {
      const out = parseStockCsv(it.text, it.name)
      if (!out.series) {
        next.push({ file: it.name, ok: false, message: out.error ?? 'Could not read this file.', warnings: out.warnings })
        continue
      }
      const s = out.series
      const exists = current.some((d) => d.ticker === s.ticker)
      current = exists ? current.map((d) => (d.ticker === s.ticker ? { ...s, name: d.name } : d)) : [...current, s]
      const last = new Date(s.dates[s.dates.length - 1]).toISOString().slice(0, 10)
      next.push({ file: it.name, ok: true, ticker: s.ticker, message: `${exists ? 'Updated' : 'Added'} ${s.ticker}: ${s.close.length} bars, latest ${last}.`, warnings: out.warnings })
    }
    setDatasets(current)
    setReports(next)
    const firstOk = next.find((r) => r.ok)?.ticker
    if (firstOk) setSelected((s) => s ?? firstOk)
  }, [])

  const importFiles = useCallback(
    async (files: File[]) => {
      setBusy(true)
      try {
        const items: Array<{ name: string; text: string }> = []
        for (const f of files) items.push({ name: f.name, text: await readText(f) })
        await importTexts(items)
      } finally {
        setBusy(false)
      }
    },
    [importTexts],
  )

  const loadDemo = useCallback(async () => {
    setBusy(true)
    try {
      const items = await Promise.all(
        DEMO_FILES.map(async (n) => {
          const res = await fetch(`${import.meta.env.BASE_URL}sample-data/${n}.csv`)
          if (!res.ok) throw new Error(`Could not load ${n}.csv`)
          return { name: `${n}.csv`, text: await res.text() }
        }),
      )
      await importTexts(items)
    } catch (e) {
      setReports([{ file: 'demo data', ok: false, message: e instanceof Error ? e.message : 'Could not load the demo files.', warnings: [] }])
    } finally {
      setBusy(false)
    }
  }, [importTexts])

  const store = useMemo<Store>(() => {
    const active = datasets.find((d) => d.ticker === selected) ?? datasets[0] ?? null
    const valid = compare.filter((t) => datasets.some((d) => d.ticker === t))
    const compareTickers = valid.length >= 2 ? valid : datasets.slice(0, 3).map((d) => d.ticker)
    return {
      datasets, settings, active, compareTickers, notes, reports, saveError, busy,
      importFiles, loadDemo,
      remove: (t) => setDatasets((d) => d.filter((x) => x.ticker !== t)),
      clear: () => { setDatasets([]); setSelected(null); setCompare([]); setReports([]) },
      rename: (oldT, nextRaw) => {
        const next = nextRaw.trim().toUpperCase().replace(/[^A-Z0-9.\-^=&]/g, '')
        if (!next) return 'Ticker cannot be empty.'
        if (next === oldT) return null
        if (datasets.some((d) => d.ticker === next)) return `${next} already exists.`
        setDatasets((d) => d.map((x) => (x.ticker === oldT ? { ...x, ticker: next, name: next } : x)))
        setSelected((s) => (s === oldT ? next : s))
        setCompare((c) => c.map((x) => (x === oldT ? next : x)))
        setNotes((n) => { const { [oldT]: v, ...rest } = n; return v === undefined ? n : { ...rest, [next]: v } })
        return null
      },
      select: setSelected,
      toggleCompare: (t) => setCompare((c) => {
        const base = c.filter((x) => datasets.some((d) => d.ticker === x))
        const cur = base.length >= 2 ? base : datasets.slice(0, 3).map((d) => d.ticker)
        return cur.includes(t) ? (cur.length > 2 ? cur.filter((x) => x !== t) : cur) : cur.length < 5 ? [...cur, t] : cur
      }),
      setSettings: (patch) => setSettingsState((s) => ({ ...s, ...patch })),
      setNote: (t, text) => setNotes((n) => ({ ...n, [t]: text })),
      dismissReports: () => setReports([]),
    }
  }, [datasets, settings, selected, compare, notes, reports, saveError, busy, importFiles, loadDemo])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside <StoreProvider>')
  return s
}

export type AnalysisOrError = Analysis | { error: string }
export const isError = (a: AnalysisOrError | undefined): a is { error: string } => !!a && 'error' in a

/** Forecast and signal for every loaded stock (no fan, so it stays fast). */
export function useAnalyses(): Map<string, AnalysisOrError> {
  const { datasets, settings } = useStore()
  return useMemo(() => {
    const m = new Map<string, AnalysisOrError>()
    for (const d of datasets) {
      try {
        m.set(d.ticker, analyse(d, { horizonMonths: settings.horizonMonths, method: settings.method }))
      } catch (e) {
        m.set(d.ticker, { error: e instanceof Error ? e.message : 'Analysis failed' })
      }
    }
    return m
  }, [datasets, settings.horizonMonths, settings.method])
}

/** Full analysis for one stock including the forecast fan for charting. */
export function useAnalysis(series: PriceSeries | null): AnalysisOrError | null {
  const { settings } = useStore()
  return useMemo(() => {
    if (!series) return null
    try {
      return analyse(series, { horizonMonths: settings.horizonMonths, method: settings.method, paths: 4000, collectFan: true })
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Analysis failed' }
    }
  }, [series, settings.horizonMonths, settings.method])
}
