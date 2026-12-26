# Forestye local ML backend

This is a local research prototype. It binds to `127.0.0.1:8765` and does not call a cloud model or market-data API.

## Windows setup

From the project root in PowerShell:

```powershell
.\scripts\setup-ml-backend.ps1
```

Start the API in a dedicated terminal:

```powershell
.\scripts\start-ml-backend.ps1
```

Health: http://127.0.0.1:8765/api/health  
Interactive API docs: http://127.0.0.1:8765/docs

## CSV panel format

One row per ticker per trading date. Required: `date,ticker,close`. Recommended: `open,high,low,volume,sector`. Optional point-in-time fundamentals:

`available_date,revenue,ebit,net_income,total_debt,cash,shares_outstanding,eps,book_value,operating_cash_flow,capex,equity,interest_expense`

Include a NIFTY 50 index series using ticker `NIFTY50` (or one of the aliases accepted in the code) if you want index-based market features. Without it, the service uses an equal-weighted proxy built from uploaded stocks. Do not mix adjusted and unadjusted prices. Use split/bonus-adjusted close prices consistently.

`available_date` must be on or before `date`. If you omit it, the service assumes fundamental values on each row were already publicly available on that date. Never copy today's financial statements into older historical rows. This would cause look-ahead bias.

A useful starting dataset has at least 500 distinct dates, multiple stocks, and preferably 500–750+ daily observations per ticker. More history and a wider, survivorship-aware universe are preferable. The 60-day model needs enough observations after the chronological split and purge gap.

## Models

For each of 5, 20 and 60 trading days, the trainer compares Ridge, Extra Trees (Random Forest regressor) and HistGradientBoosting on a chronological validation window. It selects the lowest validation MAE model, then refits on train + validation and reports performance on a later holdout. It also trains a random-forest direction classifier and, when there are enough downside examples, a separate classifier for a return of -5% or worse. Market regimes are clustered into three groups from market momentum, volatility and drawdown.

Features include price returns, momentum, realised volatility, moving-average distance, RSI, volume behaviour, market proxy returns, relative returns, rolling beta, financial margins, debt/cash ratios, FCF margin, P/E, P/B, interest coverage, ROE and sector code.

The prediction target is the stock's forward total return. The reported 90% interval is built from validation residual quantiles. Direction and downside classifier probabilities are raw and uncalibrated. Test metrics include MAE, RMSE, directional accuracy, a zero-return baseline and cross-sectional daily Rank IC where enough stocks are present.

## Local files and privacy

- Uploaded panel: `backend/storage/nse_panel.csv`
- Fitted models: `backend/model_artifacts/forestye_models.joblib`
- Training report: `backend/model_artifacts/training_report.json`
- Uploaded CSV is stored on this computer. The API binds to loopback only.
- Do not expose port 8765 to your LAN or internet. Do not upload confidential datasets to a public repository.

## Important limitations

- `backend/sample_data/nse_synthetic_panel.csv` is synthetic. It tests the software pipeline only and is not evidence of market performance.
- No live NSE feed, licensed vendor, brokerage, news API or economic-data feed is connected.
- This is not a production-ready trading system. It does not yet implement a full point-in-time corporate-action database, purged/embargoed nested cross-validation, calibrated probabilities, portfolio optimisation, realistic slippage/liquidity modelling or paper-trading surveillance.
- A trained model is not necessarily predictive. Treat all outputs as research estimates, not investment advice.
