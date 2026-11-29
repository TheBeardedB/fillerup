import Papa from 'papaparse'

export interface ParsedFillupRow {
  date: string
  odometer: string
  cost: string
  gallons: string
}

/**
 * Parse a fill-up CSV into normalised rows, sorted by date ascending.
 * Rows without a valid date or odometer are dropped.
 */
export function parseFillupCsv(csv: string): ParsedFillupRow[] {
  const parsed = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: true,
    transformHeader: h => h.trim(),
  })

  const rows = parsed.data.map(r => {
    const get = (...keys: string[]) =>
      keys.map(k => r[k] ?? r[k.toLowerCase()] ?? '').find(v => v !== '') ?? ''

    // Strip $ and commas (Apple Numbers exports odometer with commas, cost with $)
    const clean = (v: string) => v.replace(/[$,]/g, '').trim()

    // Normalise date to YYYY-MM-DD (handles both "Jun 8, 2012" and "2012-06-08")
    const rawDate = get('Date')
    let isoDate = ''
    if (rawDate) {
      const d = new Date(rawDate)
      if (!isNaN(d.getTime())) {
        isoDate = d.toISOString().split('T')[0]
      }
    }

    return {
      date:     isoDate,
      odometer: clean(get('Odometer')),
      cost:     clean(get('Cost')),
      gallons:  clean(get('Gallons')),
    }
  }).filter(r => r.date && r.odometer)

  rows.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  return rows
}
