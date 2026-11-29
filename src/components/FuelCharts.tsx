'use client'
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine,
} from 'recharts'
import { useState } from 'react'
import { format, parseISO, subDays } from 'date-fns'
import type { Fillup } from '@/db/schema'
import { cn } from '@/lib/utils'

type ChartKey = 'milesPerGallon' | 'dolPerGallon' | 'cost' | 'gallons' | 'milesTravelled'

interface Props {
  data: Fillup[]
  chartHeight?: number
  /** Render only these charts (default: all). */
  only?: ChartKey[]
}

export const CHARTS: {
  key:   ChartKey
  label: string
  short: string
  color: string
  unit:  string
  decimals: number
}[] = [
  { key: 'milesPerGallon', label: 'Miles / Gallon', short: 'MPG', color: '#60a5fa', unit: 'mpg', decimals: 2 },
  { key: 'dolPerGallon',   label: '$ / Gallon', short: '$/Gal',     color: '#f87171', unit: '$',   decimals: 3 },
  { key: 'cost',           label: 'Fill Cost', short: 'Cost',       color: '#fbbf24', unit: '$',   decimals: 2 },
  { key: 'gallons',        label: 'Gallons', short: 'Gallons',         color: '#34d399', unit: 'gal', decimals: 3 },
  { key: 'milesTravelled', label: 'Miles Travelled', short: 'Miles', color: '#a78bfa', unit: 'mi',  decimals: 0 },
]

function avg(data: Fillup[], key: keyof Fillup) {
  const vals = data.map(d => Number(d[key])).filter(n => !isNaN(n) && n > 0)
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

function fmtValue(v: number, unit: string, decimals: number) {
  return unit === '$' ? `$${v.toFixed(decimals)}` : `${v.toFixed(decimals)} ${unit}`
}

function CustomTooltip({ active, payload, unit, decimals }: any) {
  if (!active || !payload?.length) return null
  const main  = payload.find((p: any) => !String(p.dataKey).endsWith('_trend'))
  const trend = payload.find((p: any) =>  String(p.dataKey).endsWith('_trend'))
  return (
    <div className="bg-panel border border-gray-700 rounded-lg px-3 py-2 text-sm shadow-xl">
      <p className="text-gray-400 mb-1">{payload[0]?.payload?.dateLabel}</p>
      {main?.value  != null && (
        <p className="font-semibold text-white">{fmtValue(Number(main.value), unit, decimals)}</p>
      )}
      {trend?.value != null && (
        <p className="text-gray-400 text-xs mt-0.5">90-day trend {fmtValue(Number(trend.value), unit, decimals)}</p>
      )}
    </div>
  )
}

export function FuelCharts({ data, chartHeight = 200, only }: Props) {
  const baseData = data
    .filter(d => d.date)
    .map(d => ({
      ...d,
      milesPerGallon: d.milesPerGallon != null ? Number(d.milesPerGallon) : null,
      dolPerGallon:   d.dolPerGallon   != null ? Number(d.dolPerGallon)   : null,
      cost:           d.cost           != null ? Number(d.cost)           : null,
      gallons:        d.gallons        != null ? Number(d.gallons)        : null,
      milesTravelled: d.milesTravelled != null ? Number(d.milesTravelled) : null,
      dateLabel: format(parseISO(d.date as string), 'MMM d, yyyy'),
      dateShort: format(parseISO(d.date as string), "MMM ''yy"),
    }))

  // Attach a 90-day rolling average for each chart key
  const chartData = baseData.map(point => {
    const pointDate = parseISO(point.date as string)
    const cutoff    = subDays(pointDate, 90)
    const extra: Record<string, number | null> = {}
    for (const { key } of CHARTS) {
      const window = baseData.filter(p => {
        const v = p[key as keyof typeof p]
        if (v == null) return false
        const d = parseISO(p.date as string)
        return d >= cutoff && d <= pointDate
      })
      extra[`${key}_trend`] = window.length
        ? window.reduce((sum, p) => sum + (p[key as keyof typeof p] as number), 0) / window.length
        : null
    }
    return { ...point, ...extra }
  })

  // One tick per quarter (Jan/Apr/Jul/Oct), deduped
  const quarterTicks = chartData
    .filter(d => [0, 3, 6, 9].includes(parseISO(d.date as string).getMonth()))
    .map(d => d.dateShort)
    .filter((v, i, arr) => arr.indexOf(v) === i)

  return (
    <div className="space-y-6">
      {CHARTS.filter(c => !only || only.includes(c.key)).map(({ key, label, color, unit, decimals }) => {
        const average   = avg(data, key)
        const trendKey  = `${key}_trend`
        const summary   = average != null
          ? `${label} over ${data.length} fill-ups, average ${fmtValue(average, unit, decimals)}`
          : `${label}: no data`
        return (
          <div key={key} role="figure" aria-label={summary} className="bg-panel border border-line rounded-2xl p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <h2 className="font-condensed text-sm tracking-wider uppercase text-gray-200">{label}</h2>
                <span className="flex items-center gap-1.5 text-xs text-gray-400">
                  <span className="inline-block w-4 border-t-2 border-dashed opacity-60" style={{ borderColor: color }} />
                  trend
                </span>
              </div>
              {average != null && (
                <span className="text-xs text-gray-400">
                  avg {fmtValue(average, unit, decimals)}
                </span>
              )}
            </div>
            <ResponsiveContainer width="100%" height={chartHeight}>
              <LineChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e1e2e" vertical={false} />
                <XAxis
                  dataKey="dateShort"
                  ticks={quarterTicks}
                  interval="preserveStartEnd"
                  minTickGap={28}
                  tick={{ fill: '#9ca3af', fontSize: 11 }}
                  tickLine={false}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: '#9ca3af', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={v => v.toFixed(decimals > 2 ? 2 : decimals)}
                />
                <Tooltip content={<CustomTooltip unit={unit} decimals={decimals} />} />
                {average != null && (
                  <ReferenceLine
                    y={average}
                    stroke="#ffffff"
                    strokeDasharray="4 4"
                    strokeOpacity={0.4}
                  />
                )}
                {/* Raw data line */}
                <Line
                  type="monotone"
                  dataKey={key}
                  stroke={color}
                  strokeWidth={1}
                  strokeOpacity={0.4}
                  dot={false}
                  activeDot={{ r: 3, fill: color }}
                />
                {/* Rolling 90-day trend line */}
                <Line
                  type="monotone"
                  dataKey={trendKey}
                  stroke={color}
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )
      })}
    </div>
  )
}

/** One chart at a time with a segmented control: the mobile-friendly default. */
export function FuelChartSwitcher({ data, chartHeight = 260 }: { data: Fillup[]; chartHeight?: number }) {
  const [metric, setMetric] = useState<ChartKey>('milesPerGallon')
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Chart metric" className="flex gap-1 p-1 rounded-xl bg-panel border border-line overflow-x-auto">
        {CHARTS.map(c => (
          <button
            key={c.key}
            role="tab"
            aria-selected={metric === c.key}
            onClick={() => setMetric(c.key)}
            className={cn(
              'flex-1 min-h-[44px] px-3 rounded-lg font-condensed text-xs tracking-wider uppercase whitespace-nowrap transition-colors',
              metric === c.key ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white',
            )}
          >
            {c.short}
          </button>
        ))}
      </div>
      <FuelCharts data={data} chartHeight={chartHeight} only={[metric]} />
    </div>
  )
}
