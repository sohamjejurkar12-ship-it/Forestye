export const CURRENCIES = [
  { value: '', label: 'No symbol' },
  { value: '₹', label: '₹ Rupee' },
  { value: '$', label: '$ Dollar' },
  { value: '€', label: '€ Euro' },
  { value: '£', label: '£ Pound' },
]

export function fmtPrice(x: number | null | undefined, currency = ''): string {
  if (x == null || !Number.isFinite(x)) return '—'
  const locale = currency === '₹' ? 'en-IN' : 'en-US'
  const digits = Math.abs(x) >= 1 ? 2 : 4
  return `${currency}${x.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export function fmtPct(x: number | null | undefined, digits = 1, sign = true): string {
  if (x == null || !Number.isFinite(x)) return '—'
  return `${sign && x > 0 ? '+' : ''}${(x * 100).toFixed(digits)}%`
}

export const fmtNum = (x: number | null | undefined, digits = 2) => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(digits))

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function fmtDate(t: number): string {
  const d = new Date(t)
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
export function fmtMonthYear(t: number): string {
  const d = new Date(t)
  return `${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
export function fmtDayMonth(t: number): string {
  const d = new Date(t)
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`
}

export const arrow = (x: number | null | undefined) => (x == null || x >= 0 ? '↗' : '↘')
export const tone = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? '' : x >= 0 ? 'gain' : 'loss')

export const horizonLabel = (months: number) => (months === 12 ? '12 months' : months === 1 ? '1 month' : `${months} months`)

/** Calendar dates for the bars that follow `last`. */
export function futureDates(last: number, count: number, periodsPerYear: number): number[] {
  const out: number[] = []
  let t = last
  for (let i = 0; i < count; i++) {
    if (periodsPerYear >= 365) t += 86_400_000
    else if (periodsPerYear >= 200) {
      do t += 86_400_000
      while ([0, 6].includes(new Date(t).getUTCDay()))
    } else if (periodsPerYear >= 40) t += 7 * 86_400_000
    else {
      const d = new Date(t)
      t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    }
    out.push(t)
  }
  return out
}

export const daysBetween = (a: number, b: number) => Math.round((b - a) / 86_400_000)
