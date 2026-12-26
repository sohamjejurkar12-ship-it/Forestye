from __future__ import annotations

import json
import math
import os
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sklearn.cluster import KMeans
from sklearn.ensemble import ExtraTreesRegressor, HistGradientBoostingRegressor, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import brier_score_loss, mean_absolute_error, mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from scipy.stats import spearmanr

ROOT = Path(__file__).resolve().parent
STORAGE = ROOT / "storage"
ARTIFACTS = ROOT / "model_artifacts"
SAMPLE = ROOT / "sample_data" / "nse_synthetic_panel.csv"
DATA_FILE = STORAGE / "nse_panel.csv"
MODEL_FILE = ARTIFACTS / "forestye_models.joblib"
REPORT_FILE = ARTIFACTS / "training_report.json"
DATA_META_FILE = STORAGE / "dataset_meta.json"
MAX_UPLOAD = 30 * 1024 * 1024
HORIZONS = (5, 20, 60)
BENCHMARK_ALIASES = {"NIFTY", "NIFTY50", "NIFTY 50", "^NSEI", "NIFTY50.NS", "NSEI", "NIFTY_50"}
FUNDAMENTAL_COLUMNS = [
    "revenue", "ebit", "net_income", "total_debt", "cash", "shares_outstanding",
    "eps", "book_value", "operating_cash_flow", "capex", "equity", "interest_expense",
]
BASE_FEATURES = [
    "ret_1", "ret_5", "ret_20", "ret_60", "vol_20", "vol_60",
    "mom_20", "mom_60", "mom_120", "sma20_dist", "sma50_dist", "sma200_dist",
    "rsi_14", "volume_z20", "volume_change_5", "range_pct", "market_ret_5",
    "market_ret_20", "market_vol_20", "market_mom_60", "rel_ret_20", "rel_ret_60",
    "beta_60", "net_margin", "operating_margin", "debt_to_market_cap", "cash_to_debt",
    "fcf_margin", "pe_ratio", "pb_ratio", "interest_coverage", "roe",
]

STORAGE.mkdir(exist_ok=True)
ARTIFACTS.mkdir(exist_ok=True)

app = FastAPI(title="Forestye Local ML Research API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

class TrainRequest(BaseModel):
    force: bool = True


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_json(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(k): _safe_json(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_safe_json(v) for v in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return None if not np.isfinite(value) else float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if pd.isna(value) if not isinstance(value, (dict, list, tuple)) else False:
        return None
    return value


def _ticker_key(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value).strip().upper())


def _read_panel(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise HTTPException(400, "No NSE dataset is loaded. Upload a CSV first or load the synthetic sample.")
    try:
        frame = pd.read_csv(path)
    except Exception as exc:
        raise HTTPException(400, f"Could not read CSV: {exc}") from exc
    return _normalise_panel(frame)


def _normalise_panel(frame: pd.DataFrame) -> pd.DataFrame:
    if frame.empty:
        raise HTTPException(400, "The CSV is empty.")
    frame = frame.copy()
    frame.columns = [str(c).strip().lower().replace(" ", "_").replace("-", "_") for c in frame.columns]
    aliases = {"symbol": "ticker", "tradingsymbol": "ticker", "stock": "ticker", "datetime": "date", "timestamp": "date", "adj_close": "close", "close_price": "close", "ltp": "close", "price": "close", "vol": "volume"}
    frame = frame.rename(columns={k: v for k, v in aliases.items() if k in frame.columns and v not in frame.columns})
    missing = [c for c in ("date", "ticker", "close") if c not in frame.columns]
    if missing:
        raise HTTPException(400, f"Missing required columns: {', '.join(missing)}. Required: date,ticker,close. See the sample CSV.")
    frame["date"] = pd.to_datetime(frame["date"], errors="coerce", utc=True).dt.tz_convert(None).dt.normalize()
    frame["ticker"] = frame["ticker"].map(_ticker_key)
    for col in ["open", "high", "low", "close", "volume", *FUNDAMENTAL_COLUMNS]:
        if col in frame.columns:
            frame[col] = pd.to_numeric(frame[col].astype(str).str.replace(",", "", regex=False), errors="coerce")
    if "available_date" in frame.columns:
        frame["available_date"] = pd.to_datetime(frame["available_date"], errors="coerce", utc=True).dt.tz_convert(None).dt.normalize()
        future = frame["available_date"].notna() & frame["date"].notna() & (frame["available_date"] > frame["date"])
        if future.any():
            raise HTTPException(400, "Some fundamentals have available_date later than the price date. This would leak future information.")
    frame = frame.dropna(subset=["date", "ticker", "close"])
    frame = frame[(frame["close"] > 0) & frame["ticker"].ne("")]
    if frame.empty:
        raise HTTPException(400, "No valid rows remain after parsing dates, tickers and positive closing prices.")
    if frame.duplicated(["ticker", "date"]).any():
        dup = int(frame.duplicated(["ticker", "date"]).sum())
        raise HTTPException(400, f"Found {dup} duplicate ticker/date rows. Keep one daily observation per ticker.")
    frame = frame.sort_values(["ticker", "date"]).reset_index(drop=True)
    return frame


def _rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))


def _market_series(frame: pd.DataFrame) -> tuple[pd.DataFrame, str]:
    keys = frame["ticker"].unique().tolist()
    benchmark_key = next((k for k in keys if k in BENCHMARK_ALIASES), None)
    if benchmark_key:
        b = frame[frame.ticker == benchmark_key].sort_values("date")[["date", "close"]].copy()
        b["market_ret_1"] = b["close"].pct_change()
        source = f"{benchmark_key} benchmark"
    else:
        stocks = frame[~frame.ticker.isin(BENCHMARK_ALIASES)].copy()
        stocks["ret"] = stocks.groupby("ticker")["close"].pct_change()
        b = stocks.groupby("date", as_index=False)["ret"].mean().rename(columns={"ret": "market_ret_1"})
        source = "equal-weighted uploaded-stock proxy (no NIFTY index supplied)"
    b = b.sort_values("date").reset_index(drop=True)
    b["market_ret_1"] = b["market_ret_1"].replace([np.inf, -np.inf], np.nan).fillna(0.0)
    b["market_ret_5"] = (1 + b["market_ret_1"]).rolling(5).apply(np.prod, raw=True) - 1
    b["market_ret_20"] = (1 + b["market_ret_1"]).rolling(20).apply(np.prod, raw=True) - 1
    b["market_mom_60"] = (1 + b["market_ret_1"]).rolling(60).apply(np.prod, raw=True) - 1
    b["market_vol_20"] = b["market_ret_1"].rolling(20).std() * np.sqrt(252)
    b["market_peak_60"] = b["close"].rolling(60).max() if "close" in b else np.nan
    if "close" in b:
        b["market_drawdown_60"] = b["close"] / b["market_peak_60"] - 1
    else:
        market_level = (1 + b["market_ret_1"]).cumprod()
        b["market_drawdown_60"] = market_level / market_level.rolling(60).max() - 1
    return b, source


def _build_features(raw: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, Any]]:
    market, market_source = _market_series(raw)
    stock = raw[~raw.ticker.isin(BENCHMARK_ALIASES)].copy()
    if stock.empty:
        raise HTTPException(400, "The dataset contains only a benchmark index. Add individual NSE stock rows as well.")
    stock = stock.sort_values(["ticker", "date"])
    grouped = stock.groupby("ticker", group_keys=False)
    stock["log_ret_1"] = grouped["close"].transform(lambda s: np.log(s / s.shift(1)))
    for n in (1, 5, 20, 60):
        stock[f"ret_{n}"] = grouped["close"].pct_change(n)
    for n in (20, 60):
        stock[f"vol_{n}"] = grouped["log_ret_1"].transform(lambda s: s.rolling(n).std() * np.sqrt(252))
    for n in (20, 60, 120):
        stock[f"mom_{n}"] = grouped["close"].pct_change(n)
    for n in (20, 50, 200):
        avg = grouped["close"].transform(lambda s: s.rolling(n).mean())
        stock[f"sma{n}_dist"] = stock["close"] / avg - 1
    stock["rsi_14"] = grouped["close"].transform(_rsi)
    if "volume" in stock:
        vmean = grouped["volume"].transform(lambda s: s.rolling(20).mean())
        vstd = grouped["volume"].transform(lambda s: s.rolling(20).std())
        stock["volume_z20"] = (stock["volume"] - vmean) / vstd.replace(0, np.nan)
        stock["volume_change_5"] = grouped["volume"].pct_change(5)
    else:
        stock["volume_z20"] = np.nan
        stock["volume_change_5"] = np.nan
    if {"high", "low"}.issubset(stock.columns):
        stock["range_pct"] = (stock["high"] - stock["low"]) / stock["close"]
    else:
        stock["range_pct"] = np.nan
    market_cols = ["date", "market_ret_1", "market_ret_5", "market_ret_20", "market_mom_60", "market_vol_20", "market_drawdown_60"]
    stock = stock.merge(market[market_cols], on="date", how="left")
    stock["rel_ret_20"] = stock["ret_20"] - stock["market_ret_20"]
    stock["rel_ret_60"] = stock["ret_60"] - stock["market_mom_60"]
    # Rolling beta against the available market proxy.
    beta_parts = []
    for _, g in stock.groupby("ticker", sort=False):
        beta_parts.append(g["log_ret_1"].rolling(60).cov(g["market_ret_1"]) / g["market_ret_1"].rolling(60).var())
    stock["beta_60"] = pd.concat(beta_parts).sort_index()

    # Fundamental values are expected to be point-in-time: each row may only contain
    # figures publicly available on that row's date. Forward fill is per ticker only.
    present_fundamentals = [c for c in FUNDAMENTAL_COLUMNS if c in stock.columns]
    if present_fundamentals:
        stock[present_fundamentals] = stock.groupby("ticker")[present_fundamentals].ffill()
    def col(name: str) -> pd.Series:
        return stock[name] if name in stock else pd.Series(np.nan, index=stock.index)
    revenue, ebit, net_income = col("revenue"), col("ebit"), col("net_income")
    debt, cash, shares = col("total_debt"), col("cash"), col("shares_outstanding")
    equity, ocf, capex = col("equity"), col("operating_cash_flow"), col("capex")
    eps, book, interest = col("eps"), col("book_value"), col("interest_expense")
    market_cap = stock["close"] * shares
    stock["net_margin"] = net_income / revenue.replace(0, np.nan)
    stock["operating_margin"] = ebit / revenue.replace(0, np.nan)
    stock["debt_to_market_cap"] = debt / market_cap.replace(0, np.nan)
    stock["cash_to_debt"] = cash / debt.replace(0, np.nan)
    stock["fcf_margin"] = (ocf - capex) / revenue.replace(0, np.nan)
    stock["pe_ratio"] = stock["close"] / eps.replace(0, np.nan)
    stock["pb_ratio"] = stock["close"] / book.replace(0, np.nan)
    stock["interest_coverage"] = ebit / interest.replace(0, np.nan)
    stock["roe"] = net_income / equity.replace(0, np.nan)

    # A simple point-in-time sector encoding; unknown sectors remain missing.
    if "sector" in stock.columns:
        stock["sector_code"] = pd.Categorical(stock["sector"].fillna("Unknown")).codes.astype(float)
    else:
        stock["sector_code"] = np.nan
    feature_cols = [c for c in BASE_FEATURES + ["sector_code"] if c in stock.columns]
    # Keep a consistent, finite numeric feature matrix; imputers are fitted on training only.
    stock = stock.replace([np.inf, -np.inf], np.nan)
    stock = stock.sort_values(["ticker", "date"]).reset_index(drop=True)

    # Forward labels are constructed within each security, never across ticker boundaries.
    for h in HORIZONS:
        stock[f"target_{h}"] = stock.groupby("ticker")["close"].shift(-h) / stock["close"] - 1
        stock[f"target_end_{h}"] = stock.groupby("ticker")["date"].shift(-h)
    metadata = {
        "market_source": market_source,
        "tickers": sorted(stock.ticker.unique().tolist()),
        "rows": int(len(stock)),
        "dates": int(stock.date.nunique()),
        "fundamental_fields": present_fundamentals,
        "feature_count": len(feature_cols),
        "features": feature_cols,
        "warnings": [],
    }
    if not present_fundamentals:
        metadata["warnings"].append("No fundamental columns found. Price forecasts can train, but the fundamental-quality layer has no financial statement inputs.")
    elif "available_date" not in raw.columns:
        metadata["warnings"].append("Fundamentals are assumed to be point-in-time values on each price row. Do not copy today's financial statements backward across historical dates.")
    if not any(t in BENCHMARK_ALIASES for t in raw.ticker.unique()):
        metadata["warnings"].append("No NIFTY 50 benchmark row was found. Relative market features use an equal-weighted proxy from uploaded stocks, not the actual index.")
    return stock, metadata


def _split_dates(df: pd.DataFrame, horizon: int) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict[str, str]]:
    valid = df.dropna(subset=[f"target_{horizon}", f"target_end_{horizon}"]).copy()
    dates = np.array(sorted(valid.date.unique()))
    if len(dates) < 500:
        raise HTTPException(422, f"Not enough distinct dates to train all three horizons robustly. Need at least 500 trading dates; found {len(dates)}.")
    train_cut = dates[int(len(dates) * 0.70)]
    val_cut = dates[int(len(dates) * 0.85)]
    train = valid[(valid.date < train_cut) & (valid[f"target_end_{horizon}"] < train_cut)]
    val = valid[(valid.date >= train_cut) & (valid.date < val_cut) & (valid[f"target_end_{horizon}"] < val_cut)]
    test = valid[(valid.date >= val_cut)]
    if min(len(train), len(val), len(test)) < 30:
        raise HTTPException(422, f"Not enough usable samples after purging overlapping {horizon}-day labels. Add more historical rows or more tickers.")
    split = {"train_start": str(train.date.min().date()), "train_end": str(train.date.max().date()), "validation_start": str(val.date.min().date()), "validation_end": str(val.date.max().date()), "test_start": str(test.date.min().date()), "test_end": str(test.date.max().date())}
    return train, val, test, split


def _regime_model(raw: pd.DataFrame) -> tuple[dict[str, Any], dict[str, Any]]:
    market, source = _market_series(raw)
    x = market[["market_ret_20", "market_vol_20", "market_mom_60", "market_drawdown_60"]].replace([np.inf, -np.inf], np.nan).dropna()
    if len(x) < 90:
        return {}, {"status": "insufficient_data", "message": "Need at least 90 market observations for regime clustering."}
    cut = max(60, int(len(x) * 0.70))
    scaler = StandardScaler().fit(x.iloc[:cut])
    z_train = scaler.transform(x.iloc[:cut])
    km = KMeans(n_clusters=3, random_state=17, n_init=15).fit(z_train)
    labels = km.predict(scaler.transform(x))
    means = x.assign(cluster=labels).groupby("cluster").mean(numeric_only=True)
    names: dict[int, str] = {}
    ordered = means.sort_values("market_ret_20").index.tolist()
    if len(ordered) == 3:
        names[int(ordered[0])] = "Bear / weak momentum"
        names[int(ordered[1])] = "Sideways / mixed"
        names[int(ordered[2])] = "Bull / positive momentum"
    current_cluster = int(labels[-1])
    distances = km.transform(scaler.transform(x.iloc[[-1]]))[0]
    inv = 1 / np.maximum(distances, 0.05)
    probs = inv / inv.sum()
    similarity_by_name = {names.get(i, f"Regime {i+1}"): float(probs[i]) for i in range(3)}
    artifact = {"scaler": scaler, "clusterer": km, "names": names, "feature_names": list(x.columns), "source": source}
    current = {"status": "ready", "label": names.get(current_cluster, f"Regime {current_cluster+1}"), "similarity_weights": similarity_by_name, "as_of": str(x.index[-1]) if isinstance(x.index[-1], str) else str(market.loc[x.index[-1], "date"].date()) if x.index[-1] in market.index else str(market.date.iloc[-1].date()), "market_source": source}
    return artifact, current


def _metric_pack(y: np.ndarray, pred: np.ndarray, zero_baseline: bool, tickers: np.ndarray, dates: np.ndarray) -> dict[str, Any]:
    mae = float(mean_absolute_error(y, pred))
    rmse = float(np.sqrt(mean_squared_error(y, pred)))
    directional = float(np.mean((y > 0) == (pred > 0)))
    baseline_mae = float(np.mean(np.abs(y))) if zero_baseline else None
    ics = []
    temp = pd.DataFrame({"date": dates, "actual": y, "pred": pred, "ticker": tickers})
    for _, group in temp.groupby("date"):
        if len(group) >= 3 and group.actual.nunique() > 1 and group.pred.nunique() > 1:
            value = spearmanr(group.actual, group.pred).statistic
            if np.isfinite(value): ics.append(float(value))
    return {
        "mae": mae, "rmse": rmse, "directional_accuracy": directional,
        "zero_return_baseline_mae": baseline_mae,
        "mae_beats_zero_baseline": bool(mae < baseline_mae) if baseline_mae is not None else None,
        "mean_daily_rank_ic": float(np.mean(ics)) if ics else None,
        "rank_ic_observations": len(ics), "test_samples": int(len(y)),
    }


def _make_regressor(name: str) -> Pipeline:
    if name == "ExtraTrees":
        model = ExtraTreesRegressor(n_estimators=180, max_depth=10, min_samples_leaf=5, max_features=0.85, n_jobs=-1, random_state=21)
    elif name == "HistGradientBoosting":
        model = HistGradientBoostingRegressor(max_iter=180, learning_rate=0.05, max_leaf_nodes=15, l2_regularization=1.5, random_state=21)
    else:
        model = Ridge(alpha=8.0)
    return Pipeline([("imputer", SimpleImputer(strategy="median", add_indicator=True)), ("model", model)])


def _fit_horizon(df: pd.DataFrame, horizon: int, feature_cols: list[str]) -> tuple[dict[str, Any], dict[str, Any]]:
    train, val, test, split = _split_dates(df, horizon)
    target = f"target_{horizon}"
    xtr, ytr = train[feature_cols], train[target].astype(float).values
    xva, yva = val[feature_cols], val[target].astype(float).values
    xte, yte = test[feature_cols], test[target].astype(float).values
    candidates = ["Ridge", "ExtraTrees", "HistGradientBoosting"]
    scores = {}
    fitted = {}
    for name in candidates:
        pipe = _make_regressor(name)
        pipe.fit(xtr, ytr)
        pred = pipe.predict(xva)
        scores[name] = float(mean_absolute_error(yva, pred))
        fitted[name] = pipe
    chosen = min(scores, key=scores.get)
    validation_prediction = fitted[chosen].predict(xva)
    residuals = yva - validation_prediction
    residual_low, residual_high = np.quantile(residuals, [0.05, 0.95])
    combined = pd.concat([train, val], ignore_index=True)
    final_regressor = _make_regressor(chosen)
    final_regressor.fit(combined[feature_cols], combined[target].astype(float).values)
    test_prediction = final_regressor.predict(xte)
    metrics = _metric_pack(yte, test_prediction, True, test.ticker.values, test.date.values)
    metrics["validation_mae_by_model"] = scores
    metrics["selected_model"] = chosen
    metrics["validation_residual_interval_90"] = [float(residual_low), float(residual_high)]
    metrics["split"] = split

    # Separate classifiers estimate positive-return and severe-downside probabilities.
    classifier = None
    downside_classifier = None
    class_metrics: dict[str, Any] = {}
    ydir = (combined[target].astype(float).values > 0).astype(int)
    if len(np.unique(ydir)) == 2:
        classifier = Pipeline([("imputer", SimpleImputer(strategy="median", add_indicator=True)), ("model", RandomForestClassifier(n_estimators=180, max_depth=9, min_samples_leaf=6, class_weight="balanced_subsample", n_jobs=-1, random_state=31))])
        classifier.fit(combined[feature_cols], ydir)
        yte_dir = (yte > 0).astype(int)
        prob = classifier.predict_proba(xte)[:, list(classifier.named_steps["model"].classes_).index(1)]
        class_metrics["positive_return_brier"] = float(brier_score_loss(yte_dir, prob))
        class_metrics["positive_return_test_rate"] = float(np.mean(yte_dir))
        class_metrics["probability_note"] = "Raw random-forest probabilities; not yet calibrated. Use the Brier score and reliability testing before interpreting them as calibrated probabilities."
    downside = (combined[target].astype(float).values <= -0.05).astype(int)
    if len(np.unique(downside)) == 2 and int(downside.sum()) >= 20 and int((1-downside).sum()) >= 20:
        downside_classifier = Pipeline([("imputer", SimpleImputer(strategy="median", add_indicator=True)), ("model", RandomForestClassifier(n_estimators=160, max_depth=8, min_samples_leaf=7, class_weight="balanced_subsample", n_jobs=-1, random_state=41))])
        downside_classifier.fit(combined[feature_cols], downside)
    artifact = {
        "horizon": horizon, "feature_cols": feature_cols, "regressor": final_regressor,
        "classifier": classifier, "downside_classifier": downside_classifier,
        "residual_low": float(residual_low), "residual_high": float(residual_high),
        "current_metrics": metrics,
    }
    metrics["classification"] = class_metrics
    return artifact, metrics


def _summary_from_saved() -> dict[str, Any]:
    if not REPORT_FILE.exists():
        return {"trained": False}
    try:
        return json.loads(REPORT_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {"trained": False}


def _train_all() -> dict[str, Any]:
    raw = _read_panel(DATA_FILE)
    features, meta = _build_features(raw)
    artifacts: dict[str, Any] = {}
    metrics: dict[str, Any] = {}
    for h in HORIZONS:
        artifact, report = _fit_horizon(features, h, meta["features"])
        artifacts[str(h)] = artifact
        metrics[str(h)] = report
    regime_artifact, regime_current = _regime_model(raw)
    artifacts["regime"] = regime_artifact
    origin = "uploaded_csv"
    if DATA_META_FILE.exists():
        try: origin = json.loads(DATA_META_FILE.read_text(encoding="utf-8")).get("origin", origin)
        except Exception: pass
    dataset_meta = {k: v for k, v in meta.items() if k != "features"}
    dataset_meta["origin"] = origin
    dataset_meta["synthetic"] = origin == "synthetic_sample"
    if dataset_meta["synthetic"]:
        dataset_meta["warnings"].append("Synthetic sample data: this run validates the training software only and is not evidence of real NSE predictive performance.")
    payload = {
        "trained": True, "trained_at": _now(), "market": "NSE equities",
        "dataset": dataset_meta,
        "horizons": metrics, "regime": regime_current,
        "status": "research_prototype_not_validated_for_live_decisions",
    }
    joblib.dump(artifacts, MODEL_FILE)
    REPORT_FILE.write_text(json.dumps(_safe_json(payload), indent=2), encoding="utf-8")
    return _safe_json(payload)


def _load_artifacts() -> dict[str, Any]:
    if not MODEL_FILE.exists():
        raise HTTPException(409, "No trained models found. Upload data and click Train models first.")
    try:
        return joblib.load(MODEL_FILE)
    except Exception as exc:
        raise HTTPException(500, f"Could not load saved models: {exc}") from exc


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"ok": True, "service": "Forestye local ML backend", "local_only": True, "dataset_loaded": DATA_FILE.exists(), "trained": MODEL_FILE.exists(), "python": os.sys.version.split()[0]}


@app.get("/api/ml/status")
def ml_status() -> dict[str, Any]:
    report = _summary_from_saved()
    if DATA_FILE.exists():
        try:
            raw = _read_panel(DATA_FILE)
            data_status = {"rows": len(raw), "tickers": int(raw.loc[~raw.ticker.isin(BENCHMARK_ALIASES), "ticker"].nunique()), "dates": int(raw.date.nunique()), "last_date": str(raw.date.max().date()), "benchmark_present": bool(raw.ticker.isin(BENCHMARK_ALIASES).any())}
        except Exception as exc:
            data_status = {"error": str(exc)}
    else:
        data_status = {"rows": 0, "tickers": 0, "dates": 0, "last_date": None}
    return {"health": "ok", "data": data_status, "training": report}


@app.get("/api/ml/sample")
def sample_info() -> dict[str, Any]:
    return {"available": SAMPLE.exists(), "filename": SAMPLE.name, "description": "Synthetic NSE-like panel data for testing the training pipeline. It is not real market data and must never be used as investment evidence."}


@app.get("/api/ml/sample.csv")
def sample_csv():
    from fastapi.responses import FileResponse
    if not SAMPLE.exists():
        raise HTTPException(404, "Sample CSV is missing from the installation.")
    return FileResponse(SAMPLE, media_type="text/csv", filename="nse_synthetic_panel.csv")


@app.post("/api/ml/upload")
async def upload_dataset(file: UploadFile = File(...)) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Upload a .csv file.")
    content = await file.read()
    if len(content) > MAX_UPLOAD:
        raise HTTPException(413, "CSV exceeds the 30 MB local upload limit.")
    temp = STORAGE / f"upload-{uuid.uuid4().hex}.csv"
    try:
        temp.write_bytes(content)
        frame = pd.read_csv(temp)
        normal = _normalise_panel(frame)
        tickers = sorted(normal.ticker.unique().tolist())
        stock_tickers = [t for t in tickers if t not in BENCHMARK_ALIASES]
        if len(stock_tickers) < 2:
            raise HTTPException(422, "Upload at least two individual stock tickers. Include a NIFTY 50 row for benchmark-relative features where possible.")
        if normal.date.nunique() < 500:
            raise HTTPException(422, f"At least 500 distinct trading dates are required for all three horizons. Found {normal.date.nunique()}.")
        normal.to_csv(DATA_FILE, index=False)
        DATA_META_FILE.write_text(json.dumps({"origin": "uploaded_csv", "filename": file.filename, "saved_at": _now()}), encoding="utf-8")
        # Old models are no longer valid after replacing the dataset.
        if MODEL_FILE.exists(): MODEL_FILE.unlink()
        if REPORT_FILE.exists(): REPORT_FILE.unlink()
        return {"ok": True, "filename": file.filename, "rows": len(normal), "tickers": tickers, "date_start": str(normal.date.min().date()), "date_end": str(normal.date.max().date()), "fundamental_columns": [c for c in FUNDAMENTAL_COLUMNS if c in normal.columns], "message": "Dataset saved locally. Review data quality, then train the three horizons."}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(400, f"Could not validate CSV: {exc}") from exc
    finally:
        if temp.exists(): temp.unlink()


@app.post("/api/ml/load-sample")
def load_sample() -> dict[str, Any]:
    if not SAMPLE.exists():
        raise HTTPException(404, "Synthetic sample is missing.")
    shutil.copyfile(SAMPLE, DATA_FILE)
    DATA_META_FILE.write_text(json.dumps({"origin": "synthetic_sample", "saved_at": _now()}), encoding="utf-8")
    if MODEL_FILE.exists(): MODEL_FILE.unlink()
    if REPORT_FILE.exists(): REPORT_FILE.unlink()
    raw = _read_panel(DATA_FILE)
    return {"ok": True, "rows": len(raw), "tickers": sorted(raw.ticker.unique().tolist()), "date_start": str(raw.date.min().date()), "date_end": str(raw.date.max().date()), "message": "Synthetic sample loaded. This validates software functionality only, not real-market predictive performance."}


@app.post("/api/ml/train")
def train_models(_: TrainRequest = TrainRequest()) -> dict[str, Any]:
    try:
        return _train_all()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(500, f"Training failed: {type(exc).__name__}: {exc}") from exc


@app.get("/api/ml/report")
def training_report() -> dict[str, Any]:
    report = _summary_from_saved()
    if not report.get("trained"):
        raise HTTPException(404, "No training report yet. Train the models first.")
    return report


@app.get("/api/ml/predict/{ticker}")
def predict(ticker: str) -> dict[str, Any]:
    artifacts = _load_artifacts()
    raw = _read_panel(DATA_FILE)
    features, _ = _build_features(raw)
    key = _ticker_key(ticker)
    stock = features[features.ticker == key].sort_values("date")
    if stock.empty:
        raise HTTPException(404, f"Ticker {key} is not in the uploaded dataset.")
    latest = stock.iloc[[-1]]
    current_price = float(latest.close.iloc[0])
    result = {"ticker": key, "as_of": str(latest.date.iloc[0].date()), "current_price": current_price, "horizons": {}}
    for h in HORIZONS:
        model = artifacts.get(str(h))
        if not model:
            continue
        x = latest[model["feature_cols"]]
        expected = float(model["regressor"].predict(x)[0])
        lo = expected + float(model["residual_low"])
        hi = expected + float(model["residual_high"])
        probability = None
        if model.get("classifier") is not None:
            clf = model["classifier"]
            classes = list(clf.named_steps["model"].classes_)
            if 1 in classes:
                probability = float(clf.predict_proba(x)[0][classes.index(1)])
        downside = None
        if model.get("downside_classifier") is not None:
            clf = model["downside_classifier"]
            classes = list(clf.named_steps["model"].classes_)
            if 1 in classes:
                downside = float(clf.predict_proba(x)[0][classes.index(1)])
        result["horizons"][str(h)] = {
            "expected_return": expected, "lower_90_return": lo, "upper_90_return": hi,
            "probability_positive_raw": probability, "probability_loss_5pct_or_worse_raw": downside,
            "implied_price_mid": current_price * (1 + expected),
            "note": "Prediction is relative to this stock's own price return. The 90% interval is a validation-residual interval, not a guaranteed coverage interval. Classifier probabilities are uncalibrated.",
        }
    return _safe_json(result)


@app.get("/api/ml/tickers")
def tickers() -> dict[str, Any]:
    raw = _read_panel(DATA_FILE)
    return {"tickers": sorted([t for t in raw.ticker.unique() if t not in BENCHMARK_ALIASES]), "benchmark_present": any(t in BENCHMARK_ALIASES for t in raw.ticker.unique())}


@app.delete("/api/ml/dataset")
def delete_dataset() -> dict[str, Any]:
    if DATA_FILE.exists(): DATA_FILE.unlink()
    if DATA_META_FILE.exists(): DATA_META_FILE.unlink()
    if MODEL_FILE.exists(): MODEL_FILE.unlink()
    if REPORT_FILE.exists(): REPORT_FILE.unlink()
    return {"ok": True, "message": "Local dataset and model artifacts removed."}
