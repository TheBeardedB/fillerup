'use client'
import type { Fillup } from '@/db/schema'
import { fmtCurrency, lastFillMpg } from '@/lib/utils'
import { Stat } from './ui'

interface Props { data: Fillup[] }

export function StatCards({ data }: Props) {
  const valid = (v: unknown) => { const n = Number(v); return v != null && v !== '' && !isNaN(n) && isFinite(n) && n > 0 }
  const withMpg   = data.map(d => Number(d.milesPerGallon)).filter(valid)
  const withCpg   = data.map(d => Number(d.dolPerGallon)).filter(valid)
  const withCost  = data.map(d => Number(d.cost)).filter(valid)
  const withMiles = data.map(d => Number(d.milesTravelled)).filter(valid)

  const avg = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null

  const avgMpg   = avg(withMpg)
  const avgCpg   = avg(withCpg)
  const avgCost  = avg(withCost)
  const avgMiles = avg(withMiles)

  // Avg MPG already sits in the hero, so lead with the most recent fill instead.
  // If that fill has no MPG (e.g. a vehicle's first fill-up) show a dash, not an older value.
  const lastMpg = lastFillMpg(data)
  const delta   = lastMpg != null && avgMpg != null ? lastMpg - avgMpg : null

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <Stat
        label="Last Fill MPG"
        value={lastMpg != null ? lastMpg.toFixed(1) : '—'}
        sub={delta != null && (
          <span className={delta >= 0 ? 'text-emerald-400' : 'text-amber-400'}>
            {delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)} vs avg
          </span>
        )}
      />
      <Stat
        label="Avg $/Gallon"
        value={fmtCurrency(avgCpg)}
        sub={withCpg.length ? `Lowest ${fmtCurrency(Math.min(...withCpg))}` : undefined}
      />
      <Stat
        label="Avg Fill Cost"
        value={fmtCurrency(avgCost)}
        sub={withCost.length ? `Highest ${fmtCurrency(Math.max(...withCost))}` : undefined}
      />
      <Stat
        label="Avg Miles / Fill"
        value={avgMiles != null ? avgMiles.toFixed(0) : '—'}
        sub={withMiles.length ? `Longest ${Math.max(...withMiles).toFixed(0)} mi` : undefined}
      />
    </div>
  )
}
