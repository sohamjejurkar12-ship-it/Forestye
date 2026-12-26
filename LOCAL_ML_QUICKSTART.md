# Forestye ML Lab — Windows quick start

## 1. Install Python dependencies (once)

Open PowerShell in the extracted project folder:

```powershell
.\scripts\setup-ml-backend.ps1
```

## 2. Start the ML backend

Open Terminal 1:

```powershell
.\scripts\start-ml-backend.ps1
```

Leave it running. Confirm `http://127.0.0.1:8765/api/health` shows `ok: true`.

## 3. Start the React frontend

Open Terminal 2 in the project root:

```powershell
.\scripts\start-forestye-frontend.ps1
```

Open `http://localhost:5173/app/ml-lab` (or click **ML Lab** in the app navigation).

## 4. Test the training pipeline

1. Click **Load synthetic sample**.
2. Click **Train all models** and wait for training to finish.
3. Review held-out metrics for 5, 20 and 60 days.
4. Select a ticker such as `RELIANCE` and click **Generate prediction**.
5. The sample is synthetic. It verifies that the software works; it does not measure real NSE predictive performance.

## 5. Upload your own NSE panel CSV

Use one row per stock per trading date. Required columns:

```csv
 date,ticker,close
```

Recommended columns:

```csv
 date,ticker,open,high,low,close,volume,sector,available_date,revenue,ebit,net_income,total_debt,cash,shares_outstanding,eps,book_value,operating_cash_flow,capex,equity,interest_expense
```

Include multiple stocks and ideally a NIFTY50 benchmark row. At least 500 distinct trading dates are required; more history and more stocks are strongly recommended. `available_date` for financial values must not be later than the row's `date`. Use consistently adjusted daily prices.

After upload, train again. Uploading a new dataset deletes old model artifacts so predictions cannot accidentally use a model trained on the previous dataset.

## Local addresses
- Frontend: http://localhost:5173
- Backend health: http://127.0.0.1:8765/api/health
- API docs: http://127.0.0.1:8765/docs
- ML Lab: http://localhost:5173/app/ml-lab

## Local data locations
- `backend/storage/nse_panel.csv`
- `backend/model_artifacts/forestye_models.joblib`
- `backend/model_artifacts/training_report.json`

Everything in the ML backend runs locally. Keep the backend bound to 127.0.0.1; do not expose it to a network.
