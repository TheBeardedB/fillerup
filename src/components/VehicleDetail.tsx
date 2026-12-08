'use client'
import { useState } from 'react'
import Link from 'next/link'
import type { Maintenance } from '@/db/schema'
import type { VehicleWithActive } from '@/lib/garage/access'
import type { Viewer } from '@/lib/garage/levels'
import { FuelCharts } from './FuelCharts'
import { FillupTable, type FillupRow } from './FillupTable'
import { MaintenanceLog } from './MaintenanceLog'
import { MpgMeter, Stat, buttonCls } from './ui'
import { cn } from '@/lib/utils'
import { format, parseISO } from 'date-fns'

interface Props {
  vehicle: VehicleWithActive
  data: FillupRow[]
  serviceRecords: (Maintenance & { addedBy?: string | null })[]
  viewer: Viewer
}

type Tab = 'charts' | 'table' | 'service'
const TABS: { id: Tab; label: string }[] = [
  { id: 'charts',  label: 'Charts' },
  { id: 'table',   label: 'Log' },
  { id: 'service', label: 'Service' },
]

const EXPORTS = [
  { dataset: 'all',         label: 'Everything' },
  { dataset: 'fillups',     label: 'Fill-ups' },
  { dataset: 'maintenance', label: 'Service' },
] as const

export function VehicleDetail({ vehicle, data: initialData, serviceRecords, viewer }: Props) {
  const [data, setData] = useState<FillupRow[]>(initialData)
  const [tab, setTab] = useState<Tab>('charts')

  const valid = (v: unknown) => { const n = Number(v); return v != null && v !== '' && !isNaN(n) && isFinite(n) && n > 0 }
  const withCost = data.map(d => Number(d.cost)).filter(valid)
  const withGal  = data.map(d => Number(d.gallons)).filter(valid)
  const sum      = (arr: number[]) => arr.reduce((a, b) => a + b, 0)

  const last = data[data.length - 1]
  const first = data[0]
  const totalSpent = withCost.length ? sum(withCost) : null
  const currentOdo = last ? Number(last.odometer) : null

  const heroTitle = [vehicle.year, vehicle.make, vehicle.model, vehicle.trimLevel].filter(Boolean).join(' ') || vehicle.name
  const mpgValues = data.filter(d => d.milesPerGallon != null).map(d => Number(d.milesPerGallon))

  return (
    <div className="space-y-6 sm:space-y-8">

      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-6 sm:p-8">
        <div className="absolute inset-0 fuel-stripe opacity-50 pointer-events-none" />
        <div className="absolute top-0 right-0 w-72 h-72 bg-red-600/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative">
          <Link
            href="/garage"
            className="min-h-[44px] -mt-3 mb-1 inline-flex items-center font-condensed text-xs tracking-[0.12em] uppercase text-gray-400 hover:text-white transition-colors"
          >
            ← Garage
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="min-w-0">
              <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-2">
                {vehicle.name}
                {vehicle.isActive && <span className="ml-2 text-gray-400">· Active</span>}
              </p>
              <h1 className="font-display text-4xl sm:text-7xl tracking-wide text-white leading-none break-words">
                {heroTitle}
              </h1>
              <p className="font-condensed text-sm tracking-wider text-gray-400 mt-3 uppercase">
                {data.length} fill-ups
                {first && last && (
                  <> · {format(parseISO(first.date as string), 'yyyy')}–{format(parseISO(last.date as string), 'yyyy')}</>
                )}
              </p>
            </div>

            <MpgMeter values={mpgValues} />
          </div>

          {/* Exports: one disclosure instead of six chips */}
          <details className="mt-5 group">
            <summary className={buttonCls('secondary', 'sm', 'list-none cursor-pointer min-h-[44px] [&::-webkit-details-marker]:hidden')}>
              Export data
              <span className="transition-transform group-open:rotate-180" aria-hidden="true">▾</span>
            </summary>
            <div className="mt-3 grid grid-cols-[auto_1fr_1fr] gap-2 items-center max-w-sm">
              {EXPORTS.map(e => (
                <ExportRow key={e.dataset} vehicleId={vehicle.id} dataset={e.dataset} label={e.label} />
              ))}
            </div>
          </details>
        </div>
      </div>

      {/* Total stats (totals + ODO) */}
      <div className="grid grid-cols-2 gap-3">
        <Stat
          label="Total Spent"
          value={totalSpent != null
            ? `$${totalSpent.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : '—'}
          sub={withGal.length > 0 ? `${sum(withGal).toLocaleString('en-US', { maximumFractionDigits: 0 })} gal total` : undefined}
        />
        <Stat
          label="Odometer"
          value={currentOdo != null ? currentOdo.toLocaleString() : '—'}
          sub="miles"
        />
      </div>

      {/* Segmented tabs */}
      <div role="tablist" aria-label="Vehicle views" className="flex gap-1 p-1 rounded-xl bg-panel border border-line">
        {TABS.map(t => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex-1 min-h-[44px] rounded-lg font-condensed text-sm tracking-wider uppercase transition-colors',
              tab === t.id ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'charts'  && <FuelCharts data={data} chartHeight={260} />}
        {tab === 'table'   && <FillupTable data={data} viewer={viewer} onChange={setData} />}
        {tab === 'service' && <MaintenanceLog vehicle={vehicle} initialRecords={serviceRecords} currentOdo={currentOdo} viewer={viewer} />}
      </div>
    </div>
  )
}

function ExportRow({ vehicleId, dataset, label }: { vehicleId: number; dataset: string; label: string }) {
  const href = (format: 'csv' | 'json') => `/api/vehicles/${vehicleId}/export?dataset=${dataset}&format=${format}`
  return (
    <>
      <span className="font-condensed text-sm text-gray-300 pr-2">{label}</span>
      <a href={href('csv')}  className={buttonCls('secondary', 'sm')}>CSV</a>
      <a href={href('json')} className={buttonCls('secondary', 'sm')}>JSON</a>
    </>
  )
}
