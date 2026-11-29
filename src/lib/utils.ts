import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Derived fields — single source of truth */
export function calcDerived(
  prevOdometer: number | null,
  odometer: number,
  cost: number,
  gallons: number,
) {
  const dolPerGallon   = gallons > 0 ? cost / gallons : null
  const milesTravelled = prevOdometer != null ? odometer - prevOdometer : null
  const milesPerGallon = milesTravelled != null && gallons > 0
    ? milesTravelled / gallons
    : null
  return { dolPerGallon, milesTravelled, milesPerGallon }
}

export function fmt(n: number | string | null | undefined, decimals = 2) {
  if (n == null || n === '') return '—'
  return Number(n).toFixed(decimals)
}

export function fmtCurrency(n: number | string | null | undefined) {
  if (n == null || n === '') return '—'
  return `$${Number(n).toFixed(2)}`
}

/**
 * MPG of the newest fill-up (rows ordered oldest-first), or null when that
 * fill-up has no usable MPG. Never falls back to an older fill-up's value.
 */
export function lastFillMpg(rows: { milesPerGallon: unknown }[]): number | null {
  const last = rows[rows.length - 1]
  if (!last || last.milesPerGallon == null || last.milesPerGallon === '') return null
  const n = Number(last.milesPerGallon)
  return isFinite(n) && n > 0 ? n : null
}

/** Relative label for a past or future day count (positive = days ago). */
export function relativeDays(days: number): string {
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days === -1) return 'Tomorrow'
  return days > 0
    ? `${days.toLocaleString('en-US')} days ago`
    : `In ${(-days).toLocaleString('en-US')} days`
}
