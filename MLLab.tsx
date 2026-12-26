import { useCallback, useEffect, useMemo, useState } from 'react'
import './ml-lab.css'

const API = 'http://127.0.0.1:8765'

type HorizonReport = {
  mae: number; rmse: number; directional_accuracy: number; zero_return_baseline_mae: number | null
  mae_beats_zero_baseline: boolean | null; mean_daily_rank_ic: number | null; test_samples: number
  selected_model: string; validation_mae_by_model: Record<string, number>
  validation_residual_interval_90: [number, number]; split: Record<string, string>
  classification?: { positive_return_brier?: number; positive_return_test_rate?: number; probability_note?: string }
}
type TrainingReport = {
  trained?: boolean; trained_at?: string; market?: string; status?: string
  dataset?: { rows: number; tickers: string[]; dates: number; market_source: string; fundamental_fields: string[]; warnings: string[]; feature_count: number; synthetic?: boolean; origin?: string }
  horizons?: Record<string, HorizonReport>
  regime?: { status: string; label?: string; similarity_weights?: Record<string, number>; as_of?: string; market_source?: string }
}
type Status = { health?: string; data?: { rows: number; tickers: number; dates: number; last_date?: string }; training?: TrainingReport }
type Prediction = { ticker: string; as_of: string; current_price: number; horizons: Record<string, { expected_return: number; lower_90_return: number; upper_90_return: number; probability_positive_raw: number | null; probability_loss_5pct_or_worse_raw: number | null; implied_price_mid: number; note: string }> }

const pct = (v?: number | null) => v == null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`
const num = (v?: number | null, digits = 3) => v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits)

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, init)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.detail || `Local API error (${response.status})`)
  return data as T
}

export default function MLLab() {
  const [online, setOnline] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [tickers, setTickers] = useState<string[]>([])
  const [ticker, setTicker] = useState('')
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    try {
      const [health, nextStatus] = await Promise.all([api<{ ok: boolean }>('/api/health'), api<Status>('/api/ml/status')])
      setOnline(Boolean(health.ok)); setStatus(nextStatus)
      if (nextStatus.data?.rows) {
        const t = await api<{ tickers: string[] }>('/api/ml/tickers')
        setTickers(t.tickers)
        setTicker((current) => current && t.tickers.includes(current) ? current : (t.tickers[0] || ''))
      } else { setTickers([]); setTicker('') }
    } catch { setOnline(false) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const report = status?.training
  const hasData = Boolean(status?.data?.rows)
  const trained = Boolean(report?.trained)

  const upload = async () => {
    if (!file) return
    setBusy('upload'); setError(''); setNotice(''); setPrediction(null)
    try {
      const form = new FormData(); form.append('file', file)
      const result = await api<{ rows: number; tickers: string[]; date_start: string; date_end: string; message: string }>('/api/ml/upload', { method: 'POST', body: form })
      setNotice(`${result.message} ${result.rows.toLocaleString()} rows · ${result.tickers.length} tickers · ${result.date_start} to ${result.date_end}.`)
      setFile(null); await refresh()
    } catch (e) { setError(e instanceof Error ? e.message : 'Upload failed.') }
    finally { setBusy('') }
  }

  const loadSample = async () => {
    setBusy('sample'); setError(''); setNotice(''); setPrediction(null)
    try {
      const result = await api<{ rows: number; tickers: string[]; date_start: string; date_end: string; message: string }>('/api/ml/load-sample', { method: 'POST' })
      setNotice(`${result.message} ${result.rows.toLocaleString()} rows · ${result.tickers.length} tickers.`)
      await refresh()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load sample.') }
    finally { setBusy('') }
  }

  const train = async () => {
    setBusy('train'); setError(''); setNotice(''); setPrediction(null)
    try {
      const result = await api<TrainingReport>('/api/ml/train', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force: true }) })
      setStatus((s) => ({ ...(s || {}), training: result }))
      setNotice('All three forecasting models and the market-regime engine have been trained and saved locally.')
      await refresh()
    } catch (e) { setError(e instanceof Error ? e.message : 'Training failed.') }
    finally { setBusy('') }
  }

  const runPrediction = async () => {
    if (!ticker) return
    setBusy('predict'); setError(''); setNotice('')
    try { setPrediction(await api<Prediction>(`/api/ml/predict/${encodeURIComponent(ticker)}`)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Prediction failed.') }
    finally { setBusy('') }
  }

  const deleteData = async () => {
    if (!window.confirm('Delete the locally saved NSE dataset and all trained model artifacts?')) return
    setBusy('delete'); setError(''); setNotice(''); setPrediction(null)
    try { await api('/api/ml/dataset', { method: 'DELETE' }); setNotice('Local dataset and model artifacts deleted.'); await refresh() }
    catch (e) { setError(e instanceof Error ? e.message : 'Delete failed.') }
    finally { setBusy('') }
  }

  const horizonCards = useMemo(() => [5, 20, 60].map((h) => ({ horizon: h, result: report?.horizons?.[String(h)] })), [report])

  return (
    <div className="ml-page">
      <div className="ml-heading">
        <div>
          <span className="ml-eyebrow">QUANTITATIVE RESEARCH / EXPERIMENTAL</span>
          <h1>Machine learning lab</h1>
          <p>Train and evaluate NSE equity models locally across 5, 20 and 60 trading-day horizons.</p>
        </div>
        <div className={`ml-connection ${online ? 'online' : 'offline'}`}><i />{online ? 'Local ML engine connected' : 'Backend offline'}</div>
      </div>

      {!online && <div className="ml-alert danger"><b>Local backend not connected.</b><span>Start the Python backend on 127.0.0.1:8765, then refresh this page. The existing browser-only stock screens can continue to work without it.</span></div>}
      {error && <div className="ml-alert danger"><b>Action failed</b><span>{error}</span></div>}
      {notice && <div className="ml-alert success"><b>Completed</b><span>{notice}</span></div>}

      <section className="ml-panel ml-data-panel">
        <div className="ml-panel-title"><div><span className="ml-eyebrow">STEP 01</span><h2>Load an NSE research dataset</h2><p>Upload one panel CSV containing multiple stocks and dates. The file is saved only in the local backend folder.</p></div><span className="ml-tag">Local storage</span></div>
        <div className="ml-upload-row">
          <label className="ml-file-input"><input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] || null)} /><span className="ml-file-icon">↑</span><span><b>{file?.name || 'Choose NSE panel CSV'}</b><small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB selected` : 'Required: date, ticker, close. OHLCV and fundamentals are optional.'}</small></span></label>
          <button className="ml-button primary" disabled={!online || !file || Boolean(busy)} onClick={() => void upload()}>{busy === 'upload' ? 'Uploading…' : 'Upload dataset'}</button>
          <button className="ml-button secondary" disabled={!online || Boolean(busy)} onClick={() => void loadSample()}>{busy === 'sample' ? 'Loading…' : 'Load synthetic sample'}</button>
          <a className="ml-button quiet" href={`${API}/api/ml/sample.csv`} target="_blank" rel="noreferrer">Download sample CSV ↗</a>
        </div>
        <div className="ml-schema"><b>Supported columns</b><code>date, ticker, open, high, low, close, volume, sector, available_date, revenue, ebit, net_income, total_debt, cash, shares_outstanding, eps, book_value, operating_cash_flow, capex, equity, interest_expense</code><small>Use one row per ticker per trading date. Include NIFTY50 as a ticker for actual benchmark-relative market features. Fundamentals must be point-in-time values available on or before each row's date.</small></div>
        <div className="ml-stats-row">
          <div><small>Rows loaded</small><strong>{status?.data?.rows?.toLocaleString() || '—'}</strong></div>
          <div><small>Stock symbols</small><strong>{status?.data?.tickers ?? '—'}</strong></div>
          <div><small>Trading dates</small><strong>{status?.data?.dates?.toLocaleString() || '—'}</strong></div>
          <div><small>Latest date</small><strong>{status?.data?.last_date || '—'}</strong></div>
        </div>
      </section>

      <section className="ml-panel">
        <div className="ml-panel-title"><div><span className="ml-eyebrow">STEP 02</span><h2>Train forecasting models</h2><p>Each horizon compares Ridge, Extra Trees and HistGradientBoosting on a chronological validation window. The best validation model is tested on a later, untouched period.</p></div><span className={`ml-tag ${trained ? 'trained' : ''}`}>{trained ? (report?.dataset?.synthetic ? 'Synthetic data model' : 'Models trained') : 'Not trained'}</span></div>
        <div className="ml-train-box">
          <div className="ml-train-copy"><b>Three return models + risk classifiers + regime clustering</b><span>5-day · 20-day · 60-day forecasts. Model artifacts and evaluation reports are persisted locally.</span></div>
          <button className="ml-button primary large" disabled={!online || !hasData || Boolean(busy)} onClick={() => void train()}>{busy === 'train' ? 'Training models…' : trained ? 'Retrain all models' : 'Train all models'}</button>
        </div>
        {report?.dataset?.warnings?.map((warning, i) => <div className="ml-alert warning" key={i}><b>Data warning</b><span>{warning}</span></div>)}
        {trained && <div className="ml-horizon-grid">
          {horizonCards.map(({ horizon, result }) => <article className="ml-horizon-card" key={horizon}>
            <div className="ml-card-top"><span>{horizon}-DAY MODEL</span><span className="ml-tag">{result?.selected_model || '—'}</span></div>
            <strong>{pct(result?.directional_accuracy)}</strong><small>Directional accuracy · held-out test</small>
            <div className="ml-metric-list"><div><span>MAE</span><b>{pct(result?.mae)}</b></div><div><span>Zero-return baseline MAE</span><b>{pct(result?.zero_return_baseline_mae)}</b></div><div><span>Mean daily Rank IC</span><b>{num(result?.mean_daily_rank_ic)}</b></div><div><span>Test observations</span><b>{result?.test_samples?.toLocaleString() || '—'}</b></div></div>
            <div className={`ml-verdict ${result?.mae_beats_zero_baseline ? 'positive' : 'neutral'}`}>{result?.mae_beats_zero_baseline ? 'Beat zero-return baseline on test MAE' : 'Did not beat zero-return baseline on test MAE'}</div>
          </article>)}
        </div>}
        {trained && <div className="ml-split-note"><b>Chronological validation</b><span>Training, validation and test dates are ordered in time. Forward labels that cross split boundaries are purged to reduce horizon overlap leakage. This is a prototype validation design, not a full production-grade purged cross-validation system.</span></div>}
      </section>

      <section className="ml-panel">
        <div className="ml-panel-title"><div><span className="ml-eyebrow">STEP 03</span><h2>Run a model prediction</h2><p>Use the latest uploaded feature row for a ticker. Predictions are generated by the saved fitted models.</p></div></div>
        <div className="ml-predict-controls"><label><span> NSE ticker</span><select value={ticker} onChange={(e) => { setTicker(e.target.value); setPrediction(null) }} disabled={!tickers.length}><option value="">Select a stock</option>{tickers.map((t) => <option key={t} value={t}>{t}</option>)}</select></label><button className="ml-button primary" disabled={!online || !trained || !ticker || Boolean(busy)} onClick={() => void runPrediction()}>{busy === 'predict' ? 'Calculating…' : 'Generate prediction'}</button></div>
        {prediction && <div className="ml-prediction">
          <div className="ml-prediction-head"><div><span className="ml-eyebrow">MODEL OUTPUT</span><h3>{prediction.ticker}</h3><small>As of {prediction.as_of} · Latest close ₹{prediction.current_price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</small></div><span className="ml-tag">Experimental estimates</span></div>
          <div className="ml-prediction-grid">{[5,20,60].map((h) => { const p = prediction.horizons[String(h)]; return <article className="ml-prediction-card" key={h}><span>{h} TRADING DAYS</span><strong className={p.expected_return >= 0 ? 'up' : 'down'}>{pct(p.expected_return)}</strong><small>Model expected return</small><div><span>90% residual interval</span><b>{pct(p.lower_90_return)} to {pct(p.upper_90_return)}</b></div><div><span>Raw P(positive return)</span><b>{pct(p.probability_positive_raw)}</b></div><div><span>Raw P(loss ≥ 5%)</span><b>{pct(p.probability_loss_5pct_or_worse_raw)}</b></div><div><span>Implied midpoint price</span><b>₹{p.implied_price_mid.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</b></div></article> })}</div>
          <p className="ml-disclaimer">These are experimental model outputs, not calibrated probabilities or investment recommendations. The interval is based on validation residuals and does not guarantee 90% future coverage.</p>
        </div>}
      </section>

      <section className="ml-panel ml-regime-panel">
        <div className="ml-panel-title"><div><span className="ml-eyebrow">STEP 04</span><h2>Market regime monitor</h2><p>Unsupervised clustering of market momentum, volatility and drawdown features.</p></div></div>
        {report?.regime?.status === 'ready' ? <div className="ml-regime-content"><div><small>Latest cluster interpretation</small><strong>{report.regime.label}</strong><span>As of {report.regime.as_of} · {report.regime.market_source}</span></div><div className="ml-regime-probs">{Object.entries(report.regime.similarity_weights || {}).map(([name, value]) => <div key={name}><span>{name} similarity</span><b>{(value * 100).toFixed(1)}%</b><i><em style={{ width: `${value * 100}%` }} /></i></div>)}</div></div> : <div className="ml-empty">Train the models to generate a market-regime snapshot.</div>}
      </section>

      <section className="ml-panel ml-limit-panel"><div className="ml-panel-title"><div><span className="ml-eyebrow">MODEL GOVERNANCE</span><h2>What this implementation does — and does not — prove</h2></div></div><div className="ml-limit-grid"><div><b>Implemented</b><ul><li>Supervised models trained on historical panel observations</li><li>Separate 5, 20 and 60 trading-day return targets</li><li>Technical, market and optional fundamental features</li><li>Direction and severe-downside classifiers</li><li>Chronological holdout metrics and residual intervals</li><li>Three-cluster market-regime monitor</li></ul></div><div><b>Still required before real-world reliance</b><ul><li>Licensed, audited NSE data and complete corporate actions</li><li>Point-in-time fundamentals with publication timestamps</li><li>Purged/embargoed cross-validation across many market cycles</li><li>Probability calibration and reliability diagrams</li><li>Transaction-cost-aware portfolio simulation</li><li>Paper trading and independent model review</li></ul></div></div><div className="ml-bottom-actions"><span>Saved locally in <code>backend/storage</code> and <code>backend/model_artifacts</code>.</span><button className="ml-button danger" disabled={!online || !hasData || Boolean(busy)} onClick={() => void deleteData()}>{busy === 'delete' ? 'Deleting…' : 'Delete local data and models'}</button></div></section>
      <div className="ml-footnote">Forestye ML Lab is a private research prototype. Synthetic sample data is only for testing the pipeline. No live NSE feed or brokerage connection is included.</div>
    </div>
  )
}
