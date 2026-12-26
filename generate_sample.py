from pathlib import Path
import numpy as np
import pandas as pd

rng = np.random.default_rng(20261218)
dates = pd.bdate_range('2022-01-03', periods=760)
market_regimes = np.zeros(len(dates))
for i in range(len(dates)):
    if i < 180: market_regimes[i] = 0.00045
    elif i < 260: market_regimes[i] = -0.00065
    elif i < 470: market_regimes[i] = 0.00035
    elif i < 540: market_regimes[i] = -0.00035
    else: market_regimes[i] = 0.0005
market_vol = np.where((np.arange(len(dates)) >= 180) & (np.arange(len(dates)) < 260), 0.021, 0.012)
market_returns = market_regimes + rng.normal(0, market_vol)
market_close = 18000 * np.exp(np.cumsum(market_returns))
rows = []
rows_idx = []
rows_idx.append(pd.DataFrame({
    'date': dates, 'ticker': 'NIFTY50', 'open': market_close * (1+rng.normal(0,0.002,len(dates))),
    'high': market_close * 1.008, 'low': market_close * 0.992, 'close': market_close,
    'volume': rng.integers(80_000_000, 160_000_000, len(dates)),
    'sector': 'INDEX'
}))
stocks = [
    ('RELIANCE','Energy',0.95,2600,0.00020), ('TCS','IT',0.78,3400,0.00022),
    ('HDFCBANK','Banking',1.05,1500,0.00016), ('INFY','IT',0.82,1450,0.00019),
    ('ICICIBANK','Banking',1.12,950,0.00023), ('ITC','FMCG',0.58,420,0.00012),
    ('LT','Industrials',1.08,2200,0.00020), ('BHARTIARTL','Telecom',0.86,900,0.00024),
]
for ticker, sector, beta, start_price, alpha in stocks:
    idio = rng.normal(0, 0.009 + (0.002 if sector == 'IT' else 0), len(dates))
    returns = alpha + beta * market_returns + idio
    # Add weak, deliberately synthetic momentum and quality effects for pipeline exercise only.
    returns[1:] += 0.00004 * np.sign(np.cumsum(returns[:-1]))
    close = start_price * np.exp(np.cumsum(returns))
    daily_noise = rng.normal(0, 0.003, len(dates))
    open_price = close * (1 + daily_noise)
    high = np.maximum(open_price, close) * (1 + rng.uniform(0.001, 0.012, len(dates)))
    low = np.minimum(open_price, close) * (1 - rng.uniform(0.001, 0.012, len(dates)))
    volume = rng.lognormal(np.log(2_500_000), 0.35, len(dates)).astype(int)
    # Point-in-time quarterly fundamentals: each new report is available only from its release date.
    q_index = np.arange(len(dates)) // 63
    revenue_base = {'RELIANCE': 210000, 'TCS': 59000, 'HDFCBANK': 65000, 'INFY': 39000, 'ICICIBANK': 42000, 'ITC': 18000, 'LT': 52000, 'BHARTIARTL': 35000}[ticker]
    revenue_q = revenue_base * (1.025 ** q_index) * (1 + rng.normal(0, 0.015, len(dates)))
    margin = {'RELIANCE':0.12,'TCS':0.24,'HDFCBANK':0.28,'INFY':0.21,'ICICIBANK':0.25,'ITC':0.26,'LT':0.09,'BHARTIARTL':0.16}[ticker]
    ebit = revenue_q * margin
    net_income = ebit * (0.68 + rng.normal(0,0.015,len(dates)))
    debt = revenue_q * {'RELIANCE':0.65,'TCS':0.05,'HDFCBANK':5.2,'INFY':0.03,'ICICIBANK':5.0,'ITC':0.04,'LT':0.75,'BHARTIARTL':1.5}[ticker]
    cash = revenue_q * {'RELIANCE':0.18,'TCS':0.25,'HDFCBANK':0.7,'INFY':0.3,'ICICIBANK':0.6,'ITC':0.2,'LT':0.15,'BHARTIARTL':0.12}[ticker]
    shares = {'RELIANCE':6760,'TCS':362,'HDFCBANK':7600,'INFY':4140,'ICICIBANK':7100,'ITC':12500,'LT':1380,'BHARTIARTL':5700}[ticker]
    eps = (net_income * 4 / shares)
    book_value = (close * 0.55)
    available_date = dates[(q_index * 63).clip(0, len(dates)-1)]
    df = pd.DataFrame({
        'date': dates, 'ticker': ticker, 'open': open_price, 'high': high, 'low': low,
        'close': close, 'volume': volume, 'sector': sector, 'available_date': available_date,
        'revenue': revenue_q, 'ebit': ebit, 'net_income': net_income,
        'total_debt': debt, 'cash': cash, 'shares_outstanding': shares,
        'eps': eps, 'book_value': book_value, 'equity': revenue_q * 0.9,
        'operating_cash_flow': net_income * 1.35, 'capex': revenue_q * 0.045,
        'interest_expense': np.maximum(debt * 0.065, 1),
    })
    rows.append(df)
all_data = pd.concat(rows_idx + rows, ignore_index=True).sort_values(['ticker','date'])
out = Path(__file__).resolve().parent / 'sample_data' / 'nse_synthetic_panel.csv'
out.parent.mkdir(exist_ok=True)
all_data.to_csv(out, index=False, float_format='%.6f')
print(f'Wrote {len(all_data)} rows, {all_data.ticker.nunique()} tickers, {all_data.date.nunique()} dates to {out}')
