import { useEffect, useState } from 'react'
import { loggableCars, type AccessLevel } from '@/lib/garage/levels'

interface LoggableCar { id: number; name: string; isActive: boolean; level: AccessLevel; ownerLabel: string }

/** The cars the Log and Import pages can save to, with the active car preselected. */
export function useLoggableCars() {
  const [cars, setCars] = useState<LoggableCar[] | null>(null)
  const [vehicleId, setVehicleId] = useState<number | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    fetch('/api/vehicles')
      .then(r => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((all: LoggableCar[]) => {
        const loggable = loggableCars(all)
        setCars(loggable)
        const active = loggable.find(c => c.isActive) ?? loggable[0]
        if (active) setVehicleId(active.id)
      })
      .catch(() => setLoadError('Could not load your cars. Reload the page to try again.'))
  }, [])

  // noCars stays false until the list arrives, so the empty message never flashes.
  return { vehicles: cars ?? [], noCars: cars?.length === 0, vehicleId, setVehicleId, loadError }
}
