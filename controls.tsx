import { useStore } from '../lib/store'
import { CURRENCIES } from '../lib/format'

const HORIZONS: Array<[1 | 3 | 6 | 12, string]> = [[1, '1M'], [3, '3M'], [6, '6M'], [12, '1Y']]

export function HorizonControl({ label = true }: { label?: boolean }) {
  const { settings, setSettings } = useStore()
  return (
    <div className="ws-ctl">
      {label && <span>Forecast ahead</span>}
      <div className="ws-segment" role="group" aria-label="Forecast horizon">
        {HORIZONS.map(([v, text]) => (
          <button key={v} className={settings.horizonMonths === v ? 'active' : ''} onClick={() => setSettings({ horizonMonths: v })} aria-pressed={settings.horizonMonths === v}>{text}</button>
        ))}
      </div>
    </div>
  )
}

export function MethodControl() {
  const { settings, setSettings } = useStore()
  return (
    <div className="ws-segment wide" role="group" aria-label="Simulation method">
      <button className={settings.method === 'fhs' ? 'active' : ''} onClick={() => setSettings({ method: 'fhs' })} aria-pressed={settings.method === 'fhs'}>Historical shocks</button>
      <button className={settings.method === 'gbm' ? 'active' : ''} onClick={() => setSettings({ method: 'gbm' })} aria-pressed={settings.method === 'gbm'}>Normal (GBM)</button>
    </div>
  )
}

export function CurrencySelect() {
  const { settings, setSettings } = useStore()
  return (
    <select className="ws-select" value={settings.currency} onChange={(e) => setSettings({ currency: e.target.value })} aria-label="Currency symbol">
      {CURRENCIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
    </select>
  )
}
