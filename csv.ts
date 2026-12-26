/**
 * Stock-data importer. Accepts the CSV exports people actually have:
 * Yahoo Finance, Nasdaq.com, Investing.com, NSE/BSE India, Stooq, Google Sheets, plain "Date,Close".
 * Everything runs in the browser; nothing is uploaded anywhere.
 */
import { drawdowns, logReturns } from './stats';

export interface PriceSeries {
  ticker: string;
  name: string;
  source: string;
  /** Which column the prices came from, e.g. "Adj Close". */
  closeColumn: string;
  /** Epoch milliseconds at UTC midnight, ascending. */
  dates: number[];
  close: number[];
  open?: number[];
  high?: number[];
  low?: number[];
  volume?: number[];
  /** Bars per year: 252 daily, 365 for 7-day markets, 52 weekly, 12 monthly. */
  periodsPerYear: number;
}

export interface ParseOutcome {
  series: PriceSeries | null;
  error: string | null;
  warnings: string[];
}

export const MIN_ROWS = 60;
const DAY = 86_400_000;

// ---------------------------------------------------------------- tokenising

function detectDelimiter(line: string): string {
  let best = ',';
  let bestCount = 0;
  for (const d of [',', ';', '\t']) {
    let inQ = false;
    let n = 0;
    for (const ch of line) {
      if (ch === '"') inQ = !inQ;
      else if (ch === d && !inQ) n++;
    }
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

/** Minimal RFC-4180 style parser: quotes, escaped quotes, CRLF, BOM, auto-detected delimiter. */
export function parseDelimited(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const delim = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQ = false;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQ) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQ = false;
      } else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  endRow();
  return rows.map((r) => r.map((c) => c.trim()));
}

// ------------------------------------------------------------------- numbers

/** Handles "1,234.50", "1.234,50", "$231.42", "₹2,450", "1.2M", "(12.5)", "-", "null". */
export function parseNumber(raw: string): number {
  let s = raw.trim().replace(/^["']|["']$/g, '');
  if (!s || /^(-|--|null|nan|n\/a|na|#n\/a|none)$/i.test(s)) return NaN;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/^(rs\.?|inr|usd|eur|gbp)\s*/i, '').replace(/[\s$€£¥₹%+]/g, '');
  let mult = 1;
  const suffix = /^(-?[\d.,]+)([kmb])$/i.exec(s);
  if (suffix) {
    mult = { k: 1e3, m: 1e6, b: 1e9 }[suffix[2].toLowerCase() as 'k' | 'm' | 'b'];
    s = suffix[1];
  }
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (hasComma) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, '');
  }
  if (!/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(s) && !/^-?\d+\.$/.test(s)) return NaN;
  const v = Number(s) * mult;
  return Number.isFinite(v) ? (negative ? -v : v) : NaN;
}

// --------------------------------------------------------------------- dates

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function utc(y: number, m: number, d: number): number {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return NaN;
  const t = Date.UTC(y, m - 1, d);
  const chk = new Date(t);
  return chk.getUTCFullYear() === y && chk.getUTCMonth() === m - 1 && chk.getUTCDate() === d ? t : NaN;
}

const fixYear = (y: number) => (y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y);
const AMBIGUOUS = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?!\d)/;

export type DateOrder = 'dmy' | 'mdy';

export function parseDateCell(raw: string, order: DateOrder = 'dmy'): number {
  const s = raw.trim().replace(/^["']|["']$/g, '');
  if (!s) return NaN;
  if (/^\d{13}$/.test(s)) return Math.floor(Number(s) / DAY) * DAY;
  if (/^\d{10}$/.test(s)) return Math.floor((Number(s) * 1000) / DAY) * DAY;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return utc(+m[1], +m[2], +m[3]);
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return utc(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/. ]([A-Za-z]{3,9})\.?[-/., ]+(\d{2,4})/.exec(s); // 16-Dec-2025
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return utc(fixYear(+m[3]), MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(s); // Dec 16, 2025
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return utc(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = AMBIGUOUS.exec(s);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    const y = fixYear(+m[3]);
    return order === 'dmy' ? utc(y, b, a) : utc(y, a, b);
  }
  return NaN;
}

/** Decide whether 03/04/2025 means 3 April or March 4 by looking at the whole column. */
function detectDateOrder(cells: string[]): { order: DateOrder; ambiguous: boolean } {
  let firstOver12 = false;
  let secondOver12 = false;
  let any = false;
  for (const c of cells) {
    const m = AMBIGUOUS.exec(c.trim());
    if (!m) continue;
    any = true;
    if (+m[1] > 12) firstOver12 = true;
    if (+m[2] > 12) secondOver12 = true;
  }
  if (!any) return { order: 'dmy', ambiguous: false };
  if (firstOver12 && !secondOver12) return { order: 'dmy', ambiguous: false };
  if (secondOver12 && !firstOver12) return { order: 'mdy', ambiguous: false };
  const breaks = (order: DateOrder) => {
    let up = 0;
    let down = 0;
    let prev = NaN;
    for (const c of cells) {
      const t = parseDateCell(c, order);
      if (Number.isNaN(t)) continue;
      if (!Number.isNaN(prev)) {
        if (t < prev) down++;
        else if (t > prev) up++;
      }
      prev = t;
    }
    return Math.min(up, down);
  };
  const dmy = breaks('dmy');
  const mdy = breaks('mdy');
  if (dmy === mdy) return { order: 'dmy', ambiguous: true };
  return { order: dmy < mdy ? 'dmy' : 'mdy', ambiguous: false };
}

// ------------------------------------------------------------------- columns

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
const DATE_NAMES = ['date', 'datetime', 'time', 'timestamp', 'day', 'tradingdate', 'tradedate', 'period'];
const CLOSE_PRIORITY = ['adjclose', 'adjustedclose', 'close', 'closeprice', 'closelast', 'closingprice', 'price', 'last', 'ltp', 'settle', 'settlementprice'];
const OPEN_NAMES = ['open', 'openprice'];
const HIGH_NAMES = ['high', 'highprice', 'dayhigh'];
const LOW_NAMES = ['low', 'lowprice', 'daylow'];
const VOLUME_NAMES = ['volume', 'vol', 'totalvolume', 'tottrdqty', 'totaltradedquantity', 'qty'];

const findCol = (names: string[], candidates: string[], skip: number[] = []) => {
  for (const c of candidates) {
    const i = names.findIndex((n, idx) => n === c && !skip.includes(idx));
    if (i >= 0) return i;
  }
  return -1;
};

// ---------------------------------------------------------------------- main

export function deriveTicker(filename: string): string {
  let base = filename.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{2,4}$/i, '');
  base = base
    .replace(/\(\d+\)/g, ' ')
    .replace(/[-_ ]+(historical|history|data|prices?|stock|stocks|daily|weekly|monthly|quotes?|copy|download|export)\b/gi, ' ')
    .trim();
  if (/^historical/i.test(base)) return 'STOCK';
  const first = base.split(/[\s_]+/)[0] ?? '';
  const t = first.replace(/[^A-Za-z0-9.\-^=&]/g, '').toUpperCase();
  return !t || /^\d+$/.test(t) || t.length > 14 ? 'STOCK' : t;
}

export function uniqueTicker(existing: string[], wanted: string): string {
  if (!existing.includes(wanted)) return wanted;
  let i = 2;
  while (existing.includes(`${wanted}-${i}`)) i++;
  return `${wanted}-${i}`;
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};

export function parseStockCsv(text: string, filename: string): ParseOutcome {
  const warnings: string[] = [];
  const fail = (error: string): ParseOutcome => ({ series: null, error, warnings });
  const rows = parseDelimited(text);
  if (rows.length < 2) return fail('The file is empty or has only one line.');

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    if (rows[i].map(norm).some((n) => CLOSE_PRIORITY.includes(n))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    return fail(`Could not find a price column. Expected a header such as "Close", "Adj Close" or "Price". Found: ${rows[0].slice(0, 8).join(", ")}.`);
  }
  const names = rows[headerIdx].map(norm);
  const body = rows.slice(headerIdx + 1);

  let dateCol = findCol(names, DATE_NAMES);
  if (dateCol < 0) {
    const sample = body.slice(0, 30).map((r) => r[0] ?? '');
    const ok = sample.filter((c) => !Number.isNaN(parseDateCell(c, 'dmy')) || !Number.isNaN(parseDateCell(c, 'mdy'))).length;
    if (sample.length && ok / sample.length >= 0.5) dateCol = 0;
  }
  if (dateCol < 0) return fail(`Could not find a date column. Add a header named "Date". Found: ${rows[headerIdx].slice(0, 8).join(", ")}.`);

  const closeCol = findCol(names, CLOSE_PRIORITY, [dateCol]);
  if (closeCol < 0) return fail('Could not find a price column that is separate from the date column.');
  const closeColumn = rows[headerIdx][closeCol];
  const openCol = findCol(names, OPEN_NAMES, [dateCol]);
  const highCol = findCol(names, HIGH_NAMES, [dateCol]);
  const lowCol = findCol(names, LOW_NAMES, [dateCol]);
  const volCol = findCol(names, VOLUME_NAMES, [dateCol]);
  const rawCloseCol = names[closeCol] === 'adjclose' || names[closeCol] === 'adjustedclose' ? findCol(names, ['close'], [dateCol]) : -1;
  const hasOhlc = openCol >= 0 && highCol >= 0 && lowCol >= 0;

  const { order, ambiguous } = detectDateOrder(body.map((r) => r[dateCol] ?? ''));
  if (ambiguous) warnings.push('Dates such as 03/04/2025 could be day/month or month/day. Assumed day/month/year.');

  interface Row { t: number; c: number; o: number; h: number; l: number; v: number; f: number }
  const parsed: Row[] = [];
  let skipped = 0;
  let seenValid = false;
  for (const r of body) {
    const t = parseDateCell(r[dateCol] ?? '', order);
    const c = parseNumber(r[closeCol] ?? '');
    if (Number.isNaN(t) || !(c > 0)) {
      if (seenValid) skipped++;
      continue;
    }
    seenValid = true;
    const rawClose = rawCloseCol >= 0 ? parseNumber(r[rawCloseCol] ?? '') : NaN;
    parsed.push({
      t, c,
      o: openCol >= 0 ? parseNumber(r[openCol] ?? '') : NaN,
      h: highCol >= 0 ? parseNumber(r[highCol] ?? '') : NaN,
      l: lowCol >= 0 ? parseNumber(r[lowCol] ?? '') : NaN,
      v: volCol >= 0 ? parseNumber(r[volCol] ?? '') : NaN,
      f: rawClose > 0 ? c / rawClose : 1,
    });
  }
  if (skipped > 0) warnings.push(`Skipped ${skipped} row${skipped === 1 ? '' : 's'} with a missing date or price.`);

  // Sort ascending (stable), keep the last row for any repeated date.
  parsed.sort((a, b) => a.t - b.t);
  const rowsU: Row[] = [];
  let dupes = 0;
  for (const p of parsed) {
    if (rowsU.length && rowsU[rowsU.length - 1].t === p.t) {
      rowsU[rowsU.length - 1] = p;
      dupes++;
    } else rowsU.push(p);
  }
  if (dupes > 0) {
    warnings.push(
      dupes > rowsU.length * 0.2
        ? `${dupes} rows shared a date with another row (intraday data?). Kept the last row of each date.`
        : `Merged ${dupes} duplicate date${dupes === 1 ? '' : 's'}.`,
    );
  }
  if (rowsU.length < MIN_ROWS) return fail(`Only ${rowsU.length} usable rows found. At least ${MIN_ROWS} are needed to build a forecast.`);

  const dates = rowsU.map((r) => r.t);
  const close = rowsU.map((r) => r.c);
  const diffs: number[] = [];
  for (let i = 1; i < dates.length; i++) diffs.push((dates[i] - dates[i - 1]) / DAY);
  const med = median(diffs);
  let periodsPerYear: number;
  if (med <= 4) {
    const weekend = dates.filter((t) => [0, 6].includes(new Date(t).getUTCDay())).length / dates.length;
    periodsPerYear = weekend > 0.15 ? 365 : 252;
  } else if (med <= 10) periodsPerYear = 52;
  else if (med <= 45) periodsPerYear = 12;
  else return fail(`Bars are about ${Math.round(med)} days apart. Use daily, weekly or monthly data.`);

  if (rowsU.length < Math.min(periodsPerYear, 252)) {
    warnings.push(`Only ${rowsU.length} bars of history (about ${(rowsU.length / periodsPerYear).toFixed(1)} years). Forecast ranges will be wide and less reliable. A year or more is better.`);
  }
  const maxGap = Math.max(...diffs);
  if (periodsPerYear === 252 && maxGap > 10) warnings.push(`There is a ${Math.round(maxGap)}-day gap in the data. Check that no rows are missing.`);
  const lr = logReturns(close);
  const jumps = lr.filter((x) => Math.abs(x) > 0.4).length;
  if (jumps > 0) warnings.push(`${jumps} single-bar move${jumps === 1 ? '' : 's'} larger than 40%. This is often an unadjusted stock split. Prefer an "Adj Close" column.`);
  if (rawCloseCol >= 0) warnings.push('Used "Adj Close" so splits and dividends are accounted for.');

  const series: PriceSeries = {
    ticker: deriveTicker(filename),
    name: deriveTicker(filename),
    source: filename,
    closeColumn,
    dates,
    close,
    periodsPerYear,
  };
  if (hasOhlc) {
    const ok = rowsU.every((r) => r.o > 0 && r.h > 0 && r.l > 0);
    if (ok) {
      series.open = rowsU.map((r) => r.o * r.f);
      series.high = rowsU.map((r) => r.h * r.f);
      series.low = rowsU.map((r) => r.l * r.f);
    } else warnings.push('Some open/high/low values were missing, so candlesticks are turned off for this file.');
  }
  if (volCol >= 0 && rowsU.every((r) => r.v >= 0)) series.volume = rowsU.map((r) => r.v);
  // Sanity: drawdowns() must be finite for a usable series.
  if (!Number.isFinite(drawdowns(close).max)) return fail('The price column contains values that could not be read.');
  return { series, error: null, warnings };
}
