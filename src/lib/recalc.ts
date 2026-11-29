import { db } from '@/db'
import { fillups, type Fillup } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { calcDerived } from '@/lib/utils'

type Db = typeof db
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
export type DbOrTx = Db | Tx

type DerivedRow = Pick<Fillup, 'id' | 'dolPerGallon' | 'milesPerGallon' | 'milesTravelled'>

const toStr = (n: number | null) => (n != null ? String(n) : null)

/** Chronological order by odometer, ties broken by date then id. */
export function sortForDerived<T extends Pick<Fillup, 'id' | 'odometer' | 'date'>>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    Number(a.odometer) - Number(b.odometer) ||
    String(a.date).localeCompare(String(b.date)) ||
    a.id - b.id,
  )
}

/**
 * Pure: returns the rows whose stored derived values differ from what they
 * should be, given each row's previous fill-up by odometer.
 * The lowest-odometer row keeps its stored milesTravelled (CSV imports use an
 * unstored odometer-only baseline), and its MPG is recomputed from it.
 */
export function recomputeDerived(
  rows: Pick<Fillup, 'id' | 'odometer' | 'date' | 'cost' | 'gallons' | 'dolPerGallon' | 'milesPerGallon' | 'milesTravelled'>[],
): DerivedRow[] {
  const updates: DerivedRow[] = []
  let prevOdo: number | null = null
  for (const r of sortForDerived(rows)) {
    const d = calcDerived(prevOdo, Number(r.odometer), Number(r.cost), Number(r.gallons))
    if (prevOdo == null && r.milesTravelled != null) {
      const gal = Number(r.gallons)
      d.milesTravelled = Number(r.milesTravelled)
      d.milesPerGallon = gal > 0 ? d.milesTravelled / gal : null
    }
    const next: DerivedRow = {
      id:             r.id,
      dolPerGallon:   toStr(d.dolPerGallon),
      milesPerGallon: toStr(d.milesPerGallon),
      milesTravelled: toStr(d.milesTravelled),
    }
    const same = (a: string | null, b: string | null) =>
      a == null || b == null ? a === b : Math.abs(Number(a) - Number(b)) < 1e-3
    if (
      !same(r.dolPerGallon, next.dolPerGallon) ||
      !same(r.milesPerGallon, next.milesPerGallon) ||
      !same(r.milesTravelled, next.milesTravelled)
    ) updates.push(next)
    prevOdo = Number(r.odometer)
  }
  return updates
}

/** Recompute and persist derived values for every fill-up of a vehicle. */
export async function recalcVehicleFillups(vehicleId: number, tx: DbOrTx = db): Promise<void> {
  const rows = await tx.select().from(fillups).where(eq(fillups.vehicleId, vehicleId))
  for (const u of recomputeDerived(rows)) {
    await tx.update(fillups).set({
      dolPerGallon:   u.dolPerGallon,
      milesPerGallon: u.milesPerGallon,
      milesTravelled: u.milesTravelled,
    }).where(eq(fillups.id, u.id))
  }
}
