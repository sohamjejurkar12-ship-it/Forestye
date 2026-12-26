# Forestye NSE ML development plan

## Selected scope
- Initial market: NSE-listed Indian equities.
- Forecast horizons: 5, 20 and 60 trading days.
- Scope: price returns, financial fundamentals, downside risk and market regimes.
- Runtime: private local Windows development environment.

## Current implementation (prototype milestone)

1. **Panel data ingestion** — one CSV with date, ticker, close, optional OHLCV, sector and point-in-time financial fields. Validates duplicates, dates, positive closes and minimum panel breadth.
2. **Feature engineering** — 1/5/20/60-day returns; 20/60-day realised volatility; 20/60/120-day momentum; SMA distances; RSI; volume z-score/change; daily range; market returns and volatility; relative returns; rolling beta; net/operating margins; debt-to-market-cap; cash-to-debt; FCF margin; P/E; P/B; interest coverage; ROE; sector code.
3. **Three supervised return models** — for each horizon compare Ridge, Extra Trees and HistGradientBoosting using validation MAE; refit selected estimator on train + validation.
4. **Risk layer** — random-forest probability of positive return and, when the sample contains enough examples, probability of a return at or below -5%.
5. **Uncertainty layer** — empirical 5th/95th validation residual quantiles around the point forecast.
6. **Market regime layer** — three-cluster KMeans segmentation of market momentum, volatility and drawdown.
7. **Evaluation** — chronological train/validation/test windows, forward-label boundary purging, MAE, RMSE, directional accuracy, zero-return baseline MAE, daily cross-sectional Rank IC and classifier Brier score.
8. **Local integration** — FastAPI on 127.0.0.1:8765, React ML Lab route `/app/ml-lab`, persisted panel/model/report under backend/.

## Next engineering phases

### Phase 1 — Production-grade data lineage
- Add NSE security master and stable instrument identifiers; do not identify instruments by ticker alone.
- Add point-in-time fundamentals with original publication timestamps and restatement history.
- Add corporate actions, delisted securities, trading suspensions, symbol changes, adjusted/unadjusted price lineage and exchange calendars.
- Add source provenance, currency, units, missingness and freshness metadata.

### Phase 2 — Validation hardening
- Implement purged walk-forward cross-validation with embargo sized to the forecast horizon.
- Separate universe selection from model fitting; test unseen stocks and future periods.
- Add calibration curves, Brier score by probability bucket, quantile coverage and interval width.
- Benchmark against zero return, historical mean, market beta, momentum and current Forestye statistical forecast.
- Add realistic brokerage, STT, GST on brokerage, exchange charges, stamp duty, spread, impact and liquidity constraints for strategy tests.

### Phase 3 — Model expansion
- Add LightGBM/XGBoost/CatBoost candidates only after baseline data quality is established.
- Add a dedicated fundamental quality/distress model and valuation model; do not conflate valuation with short-horizon return forecasts.
- Add a point-in-time market-regime model and regime-conditioned forecast calibration.
- Add financial-news NLP only after licensed timestamped news data is available.
- Use ensemble weights learned strictly inside historical training folds.

### Phase 4 — Monitoring and governance
- Store immutable dataset snapshots, feature schema, code version, training cutoff, hyperparameters, metrics and model hash for every model release.
- Track feature drift, prediction drift, realised calibration, performance decay and missing-data changes.
- Retrain on a schedule only after monitoring checks; retain rollback to the previous model.
- Run a forward paper-trading trial before any external use.

## Acceptance gates
A model is not promoted because it has high training accuracy. It must beat simple baselines on genuinely unseen time periods, remain stable across sectors and regimes, show calibrated uncertainty, and retain useful net performance after costs. A failed gate means the model remains experimental.
