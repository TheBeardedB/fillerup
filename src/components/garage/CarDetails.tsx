import { useState } from 'react'
import { can, type AccessLevel } from '@/lib/garage/levels'

export type GarageCar = {
  id: number
  garageId: number
  name: string
  year: number | null
  make: string | null
  model: string | null
  trimLevel: string | null
  color: string | null
  licensePlate: true | null  // the API never returns the real value
  initialMileage: number | null
  vehicleType: string | null
  engineType: string | null
  oilType: string | null
  tireSize: string | null
  oilFilters: string | null  // JSON text
  level: AccessLevel
  ownerLabel: string
  fillupCount: number
}

interface OilFilter { brand: string; number: string }

export function parseFilters(json: string | null): OilFilter[] {
  if (!json) return []
  try {
    const parsed: unknown = JSON.parse(json)
    return Array.isArray(parsed)
      ? parsed.filter((f): f is OilFilter => typeof f?.brand === 'string' && typeof f?.number === 'string')
      : []
  } catch {
    return []
  }
}

const LEVEL_LABEL: Record<AccessLevel, string> = { own: 'Own', manage: 'Manage', log: 'Log', view: 'View' }

export function LevelChip({ level }: { level: AccessLevel }) {
  return (
    <span className="font-condensed text-[11px] tracking-[0.1em] uppercase text-red-300 border border-red-900/60 rounded-full px-2 py-0.5">
      {LEVEL_LABEL[level]}
    </span>
  )
}

/** A car's descriptive details: model line, specs, oil filter, fill-up count, purchase odometer and the license plate (revealed on request, Log and up). */
export function CarDetails({ car, showFillupCount = true }: { car: GarageCar; showFillupCount?: boolean }) {
  const [plate, setPlate] = useState<string | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [plateError, setPlateError] = useState(false)
  const filters = parseFilters(car.oilFilters)

  async function togglePlate() {
    if (plate) { setPlate(null); return }
    setRevealing(true)
    setPlateError(false)
    try {
      const res = await fetch(`/api/vehicles/${car.id}/license-plate`)
      if (!res.ok) throw new Error()
      setPlate((await res.json()).plate)
    } catch {
      setPlateError(true)
    } finally {
      setRevealing(false)
    }
  }

  return (
    <div>
      <div className="font-condensed text-sm text-gray-300 tracking-wide">
        {[car.year, car.make, car.model, car.trimLevel, car.color].filter(Boolean).join(' · ')}
      </div>
      {(car.vehicleType || car.engineType || car.oilType || car.tireSize) && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {car.vehicleType && <SpecChip label={car.vehicleType} />}
          {car.engineType  && <SpecChip label={car.engineType} />}
          {car.oilType     && <SpecChip label={car.oilType} color="amber" />}
          {car.tireSize    && <SpecChip label={car.tireSize} />}
        </div>
      )}
      {filters.length > 0 && (
        <div className="mt-2 font-condensed text-sm text-gray-400">
          Oil filter: {filters.map(f => `${f.brand} ${f.number}`).join(' · ')}
        </div>
      )}
      <div className="font-condensed text-sm text-gray-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
        {showFillupCount && <span>{car.fillupCount} fill-up{car.fillupCount !== 1 ? 's' : ''}</span>}
        {car.initialMileage != null && <span>Odometer at purchase: {car.initialMileage.toLocaleString()} mi</span>}
      </div>
      {car.licensePlate && can(car.level, 'revealPlate') && (
        <div className="mt-2 flex items-center gap-1 font-condensed text-sm text-gray-400">
          <span>Plate</span>
          {plate ? <span className="text-gray-200">{plate}</span> : <span aria-hidden="true">••• ••••</span>}
          <button
            onClick={togglePlate}
            disabled={revealing}
            className="w-11 h-11 -my-3 inline-flex items-center justify-center text-gray-400 hover:text-white transition-colors"
            aria-label={plate ? 'Hide license plate' : 'Show license plate'}
          >
            {revealing ? '…' : <EyeIcon open={!!plate} />}
          </button>
          {plateError && <span role="alert" className="text-red-400">Could not show the plate. Try again.</span>}
        </div>
      )}
    </div>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  if (!open) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.5 17.5 0 0 1-4.1 4.9" />
      <path d="M6.1 6.1A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.9 10.9 0 0 0 2.1-.1" />
    </svg>
  )
}

function SpecChip({ label, color = 'default' }: { label: string; color?: 'default' | 'amber' }) {
  const cls = color === 'amber'
    ? 'bg-amber-900/20 border-amber-900/40 text-amber-300'
    : 'bg-ink border-line text-gray-300'
  return (
    <span className={`font-condensed text-xs tracking-[0.08em] uppercase border rounded-md px-2 py-0.5 ${cls}`}>
      {label}
    </span>
  )
}
