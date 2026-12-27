# Forestye

### Quantitative Equity Research & Machine Learning Platform

Forestye is a local-first quantitative equity research platform designed to analyse stocks, estimate potential future returns, evaluate financial characteristics and assess market risk.

Built initially for **Indian equities (NSE)**, Forestye combines statistical forecasting, machine learning, technical indicators, financial data and market-regime analysis in one research environment.

The project aims to make quantitative equity research more transparent, data-driven and accessible.

> **Project status:** Experimental local research prototype. Model outputs have not demonstrated a reliable predictive advantage on real NSE market data.

---

## Overview

Forestye currently provides two complementary research systems:

**1. Statistical Research Engine**
- Historical stock-price analysis.
- Logarithmic return calculations.
- EWMA volatility estimation.
- Bayesian drift shrinkage.
- Monte Carlo price simulations.
- Bearish and bullish forecast ranges.
- Risk measurements and historical model checks.
- Technical signal generation.

**2. Machine Learning Research Lab**
- NSE-focused historical dataset ingestion.
- Technical and financial feature engineering.
- Supervised return forecasting.
- 5, 20 and 60 trading-day prediction horizons.
- Downside-risk classification.
- Market-regime clustering.
- Chronological model validation.
- Local model training and persistence.

---

## Core Features

| Feature | Description |
|---|---|
| Stock Analysis | Examine historical price movements and quantitative indicators. |
| Statistical Forecasting | Generate possible future price distributions using Monte Carlo simulation. |
| ML Forecasting | Train models to estimate forward returns at three different horizons. |
| Fundamental Features | Incorporate available financial ratios and company-level metrics. |
| Risk Analysis | Estimate downside risk, volatility and potential losses. |
| Market Regimes | Cluster market conditions using momentum, volatility and drawdown. |
| Model Evaluation | Review MAE, RMSE, directional accuracy and Rank IC. |
| Stock Comparison | Compare multiple stocks within the research workspace. |
| CSV Data Import | Upload historical stock data for local analysis. |
| Local Execution | Run the research backend and frontend on your own computer. |

---

## Machine Learning Architecture

Forestye's ML backend is developed in Python using Scikit-learn.

### Forecasting models

For each forecasting horizon, the training pipeline compares:

- Ridge Regression
- Extra Trees Regressor
- HistGradientBoosting Regressor

The model with the lowest validation MAE is selected and evaluated on a later chronological test period.

### Forecasting horizons

| Horizon | Prediction target |
|---|---|
| 5 trading days | Short-term forward return |
| 20 trading days | Medium-term forward return |
| 60 trading days | Longer-term forward return |

### Risk models

The current implementation includes:
- Positive-return classification.
- Severe downside classification (return of -5% or worse, where sufficient training examples exist).
- Validation-residual-based forecast intervals.

### Market-regime detection

A KMeans clustering model identifies three market-condition clusters using:
- Market momentum.
- Market volatility.
- Market drawdown.

These clusters represent similarity-based market regimes, not calibrated probabilities of entering a bull or bear market.

### Feature engineering

The current feature pipeline includes:

**Technical and price features**
- Historical returns.
- Momentum.
- RSI.
- Moving-average distances.
- Realised volatility.
- Volume behaviour.
- Daily price range.

**Market features**
- Benchmark returns.
- Relative stock returns.
- Rolling beta.
- Market volatility.

**Fundamental features**
- Revenue and operating margins.
- Debt and cash ratios.
- Free-cash-flow margin.
- P/E and P/B.
- Interest coverage.
- Return on equity.

Fundamental features are optional and depend on the availability and quality of uploaded data.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite |
| Styling | CSS, Tailwind CSS |
| Backend | Python, FastAPI |
| Data Processing | Pandas, NumPy |
| Machine Learning | Scikit-learn |
| Scientific Computing | SciPy |
| Model Persistence | Joblib |
| Statistical Analysis | Custom Python and TypeScript modules |

---

## Local Installation

Forestye is currently designed for private local execution.

### Requirements

- Windows 10/11 or compatible operating system.
- Node.js 20.19 or newer.
- Python 3.11 or newer.
- Git (optional).
- 8 GB RAM minimum; 16 GB recommended.

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/forestye.git
cd forestye
```

Replace `YOUR_USERNAME` with your GitHub username.

### 2. Install frontend dependencies

```bash
npm install
```

### 3. Set up the ML backend

Open PowerShell in the project root:

```powershell
.\scripts\setup-ml-backend.ps1
```

This creates the local Python virtual environment and installs backend dependencies.

### 4. Start the backend

Open a dedicated terminal:

```powershell
.\scripts\start-ml-backend.ps1
```

The backend runs at:

`http://127.0.0.1:8765`

API health check:

`http://127.0.0.1:8765/api/health`

Interactive API documentation:

`http://127.0.0.1:8765/docs`

### 5. Start the frontend

Open a second terminal:

```powershell
npm run dev
```

Open:

`http://localhost:5173`

Navigate to **ML Lab** or visit:

`http://localhost:5173/app/ml-lab`

---

## Training Your First Model

1. Start the Python backend.
2. Start the React frontend.
3. Open the ML Lab.
4. Select **Load synthetic sample**.
5. Select **Train all models**.
6. Wait for the three forecasting horizons to finish training.
7. Review the validation and held-out test metrics.
8. Select a ticker.
9. Generate a prediction.

The synthetic dataset is provided to test the software pipeline. It does not represent actual NSE market observations and must not be used to establish real-world predictive performance.

---

## Uploading Your Own Financial Data

Forestye accepts a combined CSV panel containing multiple securities.

### Required columns

```csv
date,ticker,close
```

### Recommended columns

```csv
open,high,low,volume,sector
```

### Optional fundamental columns

```csv
available_date,revenue,ebit,net_income,total_debt,cash,shares_outstanding,eps,book_value,operating_cash_flow,capex,equity,interest_expense
```

### Data requirements

- One row per ticker per trading date.
- At least 500 distinct trading dates.
- Multiple securities are strongly recommended.
- Preferably 500–750 or more daily observations per ticker.
- Include a NIFTY50 benchmark series where possible.
- Use consistently adjusted historical prices.
- Keep financial figures in consistent units.
- Ensure financial information was publicly available on the corresponding historical date.

**Important:** Incorrect timestamps or the use of future financial information can introduce look-ahead bias and invalidate model evaluations.

---

## Model Evaluation

Forestye evaluates trained models using:

| Metric | Purpose |
|---|---|
| MAE | Measures average absolute prediction error. |
| RMSE | Penalises larger prediction errors. |
| Directional Accuracy | Measures the frequency of correct predicted directions. |
| Rank IC | Measures the relationship between predicted and actual cross-sectional returns. |
| Zero-return Baseline | Checks whether the model improves upon a simple no-change forecast. |
| Brier Score | Evaluates classification probability error. |

The training pipeline uses chronological train, validation and test periods, with forward-label boundary purging.

A model should not be considered successful merely because it performs well on its training data.

Future development will add more rigorous purged walk-forward validation, probability calibration, transaction-cost-aware portfolio testing and performance monitoring.

---

## Local Data and Privacy

The ML backend binds to `127.0.0.1:8765` and is intended for local use.

Important local paths:

```text
backend/
├── model_artifacts/
│   ├── forestye_models.joblib
│   └── training_report.json
│
├── sample_data/
│   └── nse_synthetic_panel.csv
│
└── storage/
    └── nse_panel.csv
```

Uploaded datasets and trained models are stored on the local computer.

No live market-data provider, brokerage connection, cloud AI service or external financial-data API is currently connected.

Do not expose the local backend to the public internet. Do not commit private financial datasets, credentials or model artifacts to a public repository.

---

## Development Roadmap

### Phase 1 — Data Infrastructure
- NSE security master.
- Historical market data integration.
- Corporate-action adjustments.
- Point-in-time financial statements.
- Data provenance and quality validation.

### Phase 2 — Model Validation
- Purged walk-forward cross-validation.
- Probability calibration.
- Forecast interval coverage testing.
- Sector-wise performance evaluation.
- Benchmark comparisons.

### Phase 3 — Advanced Quantitative Research
- Dedicated fundamental-quality model.
- Valuation and financial-distress analysis.
- XGBoost, LightGBM and CatBoost experiments.
- Advanced market-regime detection.
- Sector-relative ranking.

### Phase 4 — Research Intelligence
- Timestamped financial-news analysis.
- Macro-economic feature integration.
- Explainable model outputs.
- Scenario and sensitivity analysis.

### Phase 5 — Monitoring and Deployment
- Model versioning.
- Prediction and feature-drift monitoring.
- Automated retraining evaluation.
- Paper-trading validation.
- Production-grade security and infrastructure.

---

## Limitations and Disclaimer

Forestye is an experimental quantitative research project.

Current limitations include:

- No live NSE market-data integration.
- No licensed financial-data provider.
- Synthetic sample data is not evidence of predictive accuracy.
- Direction and downside classifier probabilities are not calibrated.
- Forecast intervals are empirical estimates and do not guarantee coverage.
- Market-regime clusters are not probabilistic regime forecasts.
- No dedicated trained fundamental-quality or valuation model.
- No complete point-in-time corporate-action or delisted-security database.
- No realistic portfolio execution, slippage or liquidity simulation.

Forestye is not a registered investment adviser or research analyst service. Its outputs are experimental research estimates, not investment recommendations or guarantees of future performance.

Always independently verify financial information and assess risk before making investment decisions.

---

## Contributing

Forestye is under active development.

Contributions, technical discussions, bug reports and research suggestions are welcome.

When proposing model improvements, include:
- Dataset description and provenance.
- Feature definitions.
- Training and validation methodology.
- Out-of-sample evaluation results.
- Known limitations and potential sources of leakage.

---

## Project Vision

The long-term vision of Forestye is to develop an explainable, data-driven equity research platform that brings together quantitative modelling, financial intelligence, risk analysis and machine learning.

The objective is not simply to predict stock prices, but to understand the evidence, uncertainty and risks behind every research conclusion.

**Forestye — Research the numbers. Understand the risk.**
