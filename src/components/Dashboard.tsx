'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import type { Fillup } from '@/db/schema'
import type { VehicleWithActive } from '@/lib/garage/access'
import { FuelChartSwitcher } from './FuelCharts'
import { StatCards } from './StatCards'
import { Chip, MpgMeter, buttonCls, labelCls } from './ui'
import { cn } from '@/lib/utils'
import { format, parseISO, subYears } from 'date-fns'

interface Props {
  data: Fillup[]
  vehicles: VehicleWithActive[]
}

export function Dashboard({ data, vehicles }: Props) {
  const { data: session } = useSession()

  // All vehicle IDs selected by default
  const allIds = vehicles.map(v => v.id)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set(allIds))

  function toggleVehicle(id: number) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        // Don't allow deselecting the last one
        if (next.size === 1) return prev
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const filteredData = vehicles.length > 0
    ? data.filter(d => d.vehicleId != null && selectedIds.has(d.vehicleId))
    : data

  const twoYearsAgo = subYears(new Date(), 2)
  const recentData = filteredData.filter(d => d.date && new Date(d.date as string) >= twoYearsAgo)

  const first = filteredData[0]
  const last  = filteredData[filteredData.length - 1]
  const totalMiles = last && first
    ? Number(last.odometer) - Number(first.odometer)
    : null

  const heroLabel = selectedIds.size === allIds.length
    ? 'All Vehicles'
    : vehicles.filter(v => selectedIds.has(v.id)).map(v => v.name).join(', ')

  const mpgValues = filteredData.filter(d => d.milesPerGallon != null).map(d => Number(d.milesPerGallon))

  return (
    <div className="space-y-6 sm:space-y-8">

      {/* Hero header */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-6 sm:p-8">
        <div className="absolute inset-0 fuel-stripe opacity-50 pointer-events-none" />
        <div className="absolute top-0 right-0 w-72 h-72 bg-red-600/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div>
            <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-2">
              {heroLabel}
            </p>
            <h1 className="font-display text-5xl sm:text-8xl tracking-wide text-white leading-none">
              FILL <span className="text-red-600">&apos;ER</span> UP
            </h1>
            <p className="font-condensed text-sm tracking-wider text-gray-400 mt-3 uppercase">
              {filteredData.length} fill-ups
              {totalMiles != null && <> · {totalMiles.toLocaleString()} mi tracked</>}
              {first && last && (
                <> · {format(parseISO(first.date as string), 'yyyy')}–{format(parseISO(last.date as string), 'yyyy')}</>
              )}
            </p>
          </div>

          <MpgMeter values={mpgValues} />
        </div>

        {/* Desktop primary action; phones use the tab bar */}
        {session && (
          <Link href="/entry" className={buttonCls('primary', 'md', 'relative mt-6 hidden sm:inline-flex')}>
            + Log Fill-Up
          </Link>
        )}
      </div>

      {/* Vehicle filter chips */}
      {vehicles.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by vehicle">
          {vehicles.map(v => (
            <Chip key={v.id} selected={selectedIds.has(v.id)} onClick={() => toggleVehicle(v.id)}>
              {v.name}
              {v.isActive && <span className="ml-1.5 text-red-500" aria-label="(active)">·</span>}
            </Chip>
          ))}
        </div>
      )}

      <StatCards data={filteredData} />

      {/* 2-year chart preview */}
      <div>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className={labelCls}>Last 2 Years</h2>
          {vehicles.length > 0 && (
            <Link
              href="/garage"
              className={cn('font-condensed text-xs tracking-wider uppercase text-red-400 hover:text-red-300 transition-colors', 'min-h-[44px] inline-flex items-center')}
            >
              By vehicle →
            </Link>
          )}
        </div>
        <FuelChartSwitcher data={recentData} chartHeight={280} />
      </div>
    </div>
  )
}
