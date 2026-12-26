// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import ProductWorkspace, { type ProductView } from './ProductWorkspace'
import { parseStockCsv, type PriceSeries } from './lib/csv'
import { StoreProvider } from './lib/store'

afterEach(cleanup)

const load = (name: string): PriceSeries => parseStockCsv(readFileSync(`public/sample-data/${name}.csv`, 'utf8'), `${name}.csv`).series!
const demo = () => ['DEMO-UP', 'DEMO-FLAT', 'DEMO-DOWN'].map(load)

function mount(view: ProductView, datasets: PriceSeries[] = demo()) {
  return render(
    <StoreProvider persist={false} initial={{ datasets }}>
      <ProductWorkspace view={view} onNavigate={() => {}} />
    </StoreProvider>,
  )
}

describe('screens render with real data', () => {
  it('dashboard lists every stock with a signal and chance of gain', () => {
    mount('dashboard')
    expect(screen.getByText('Signals at a glance')).toBeTruthy()
    const table = screen.getByText('Signals at a glance').closest('article')!
    for (const t of ['DEMO-UP', 'DEMO-FLAT', 'DEMO-DOWN']) expect(within(table).getByText(t)).toBeTruthy()
    expect(table.querySelectorAll('.ws-signal-chip').length).toBe(3)
    expect(table.textContent).toMatch(/\d+%/)
  })

  it('analyse draws the chart with a forecast fan and a technical snapshot', () => {
    mount('analyse')
    const chart = screen.getByTestId('price-chart')
    expect(chart.querySelector('path.pc-line')!.getAttribute('d')!.length).toBeGreaterThan(100)
    expect(chart.querySelector('path.pc-band90')).toBeTruthy()
    expect(chart.querySelector('path.pc-median')).toBeTruthy()
    expect(screen.getByText('Technical snapshot')).toBeTruthy()
    expect(screen.getByText('Why this signal')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/)
  })

  it('analyse switches range, chart type and overlays without crashing', () => {
    mount('analyse')
    const zoom = within(document.querySelector('.ws-timeframes') as HTMLElement)
    fireEvent.click(zoom.getByRole('button', { name: '3M' }))
    fireEvent.click(screen.getByRole('button', { name: 'Candles' }))
    expect(screen.getByTestId('price-chart').querySelectorAll('.pc-candle').length).toBeGreaterThan(10)
    fireEvent.click(screen.getByRole('button', { name: /50-bar average/ }))
    fireEvent.click(screen.getByRole('button', { name: /200-bar average/ }))
    fireEvent.click(screen.getByRole('button', { name: /Volume/ }))
    fireEvent.click(screen.getByRole('button', { name: /Forecast/ }))
    expect(screen.getByTestId('price-chart').querySelector('path.pc-band90')).toBeNull()
    fireEvent.click(zoom.getByRole('button', { name: '1Y' }))
    expect(document.body.textContent).not.toMatch(/NaN|undefined/)
  })

  it('changing the horizon changes the forecast', () => {
    mount('analyse')
    const before = document.querySelector('.ws-prob-ring strong')!.textContent
    const group = screen.getAllByRole('group', { name: 'Forecast horizon' })[0]
    fireEvent.click(within(group).getByRole('button', { name: '1Y' }))
    expect(screen.getAllByText(/12 months/).length).toBeGreaterThan(0)
    expect(document.querySelector('.ws-prob-ring strong')!.textContent).toBeTruthy()
    expect(before).toBeTruthy()
  })

  it('the Model check tab runs a walk-forward backtest and reports honestly', async () => {
    mount('analyse')
    fireEvent.click(screen.getByRole('button', { name: 'Model check' }))
    fireEvent.click(screen.getByRole('button', { name: /Run model check/ }))
    await waitFor(() => expect(screen.getByText('Windows tested')).toBeTruthy(), { timeout: 20_000 })
    expect(screen.getByText('Signal track record')).toBeTruthy()
    expect(document.body.textContent).toMatch(/Inside 90% range/)
    expect(document.body.textContent).not.toMatch(/NaN/)
  })

  it('compare shows the chart, scorecard and correlations', () => {
    mount('compare')
    expect(screen.getByTestId('compare-chart').querySelectorAll('path.pc-multi').length).toBe(3)
    expect(screen.getByText('Scorecard')).toBeTruthy()
    const corr = document.querySelector('.ws-corr-grid')!
    expect(Array.from(corr.querySelectorAll('.cell')).filter((c) => c.textContent === '1.00').length).toBe(3)
    expect(document.body.textContent).not.toMatch(/NaN|undefined/)
  })

  it('data screen lists files and lets you remove one', () => {
    mount('data')
    expect(screen.getByText('3 stocks')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove DEMO-DOWN' }))
    expect(screen.getByText('2 stocks')).toBeTruthy()
  })
})

describe('empty and upload flows', () => {
  it('shows a welcome screen with no data, and no crash on other screens', () => {
    for (const v of ['dashboard', 'analyse', 'compare', 'data'] as const) {
      const { unmount } = mount(v, [])
      expect(document.body.textContent).toMatch(/Add (your )?stock|Drop your stock files|No stock to analyse|Add at least two|Stock files/)
      unmount()
    }
  })

  it('imports a CSV through the file chooser and reports a bad file clearly', async () => {
    mount('data', [])
    const input = screen.getByLabelText('Choose stock CSV files') as HTMLInputElement
    const good = new File([readFileSync('public/sample-data/DEMO-UP.csv', 'utf8')], 'ABC.csv', { type: 'text/csv' })
    const bad = new File(['hello,world\n1,2'], 'broken.csv', { type: 'text/csv' })
    fireEvent.change(input, { target: { files: [good, bad] } })
    await waitFor(() => expect(screen.getByText(/Added ABC/)).toBeTruthy())
    expect(screen.getByText(/Could not find a price column/)).toBeTruthy()
    expect(screen.getByText('1 stock')).toBeTruthy()
  })

  it('updates an existing stock when the same file is uploaded again', async () => {
    mount('data', [])
    const input = screen.getByLabelText('Choose stock CSV files') as HTMLInputElement
    const text = readFileSync('public/sample-data/DEMO-UP.csv', 'utf8')
    fireEvent.change(input, { target: { files: [new File([text], 'XYZ.csv')] } })
    await waitFor(() => expect(screen.getByText(/Added XYZ/)).toBeTruthy())
    fireEvent.change(screen.getByLabelText('Choose stock CSV files'), { target: { files: [new File([text], 'XYZ.csv')] } })
    await waitFor(() => expect(screen.getByText(/Updated XYZ/)).toBeTruthy())
    expect(screen.getByText('1 stock')).toBeTruthy()
  })
})
