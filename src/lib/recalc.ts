import { asc, eq } from 'drizzle-orm'
import { db } from '../db'
import { fillups, vehicles } from '../db/schema'
import { calcDerived } from './utils'

export type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

export type FillupRow = {
  id: number
  date: string
  odometer: string
  cost: string
  gallons: string
  dolPerGallon: string | null
  milesPerGallon: string | null
  milesTravelled: string | null
}

export type DerivedUpdate = Pick<FillupRow, 'id' | 'dolPerGallon' | 'milesPerGallon' | 'milesTravelled'>

// Round to the column's numeric scale so unchanged rows compare equal to what Postgres returns.
const toNumeric = (n: number | null, scale: number) => (n == null ? null : String(Number(n.toFixed(scale))))
const same = (a: string | null, b: string | null) => (a == null || b == null ? a === b : Number(a) === Number(b))

/**
 * Recompute derived fields for one vehicle's fill-ups, ordered by odometer
 * (then date, then id). Each row's previous fill-up is the one before it by odometer.
 * The lowest-odometer row has no previous row, so it keeps its stored milesTravelled
 * (set from a CSV odometer-only baseline row, which is not stored) and MPG is derived from it.
 * Returns only rows whose derived values changed.
 */
export function recomputeDerived(rows: FillupRow[]): DerivedUpdate[] {
  const sorted = [...rows].sort((a, b) =>
    Number(a.odometer) - Number(b.odometer) || a.date.localeCompare(b.date) || a.id - b.id)

  const updates: DerivedUpdate[] = []
  sorted.forEach((r, i) => {
    const odo = Number(r.odometer)
    const gal = Number(r.gallons)
    // A non-positive baseline can only come from bad input, so treat it as no baseline.
    const baseline = i === 0 && r.milesTravelled != null && Number(r.milesTravelled) > 0 ? r.milesTravelled : null
    const prevOdo = i > 0
      ? Number(sorted[i - 1].odometer)
      : baseline != null ? odo - Number(baseline) : null
    const d = calcDerived(prevOdo, odo, Number(r.cost), gal)

    const next: DerivedUpdate = {
      id: r.id,
      dolPerGallon:   toNumeric(d.dolPerGallon, 4),
      milesTravelled: i === 0 ? baseline : toNumeric(d.milesTravelled, 1),
      milesPerGallon: toNumeric(d.milesPerGallon, 4),
    }
    if (!same(next.dolPerGallon, r.dolPerGallon) ||
        !same(next.milesTravelled, r.milesTravelled) ||
        !same(next.milesPerGallon, r.milesPerGallon)) updates.push(next)
  })
  return updates
}

/** Recalculate and persist derived fields for every fill-up of a vehicle. Call after any insert, import, edit or delete. */
export async function recalcVehicleFillups(vehicleId: number, tx: DbOrTx = db): Promise<void> {
  // Runs in its own transaction (a savepoint when tx is already one) and locks the vehicle row,
  // so concurrent inserts for the same vehicle recalculate one after another and the last one
  // sees every committed fill-up.
  await tx.transaction(async t => {
    await t.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, vehicleId)).for('no key update')
    await recalcLocked(vehicleId, t)
  })
}

async function recalcLocked(vehicleId: number, tx: DbOrTx): Promise<void> {
  const rows = await tx
    .select({
      id: fillups.id, date: fillups.date, odometer: fillups.odometer, cost: fillups.cost, gallons: fillups.gallons,
      dolPerGallon: fillups.dolPerGallon, milesPerGallon: fillups.milesPerGallon, milesTravelled: fillups.milesTravelled,
    })
    .from(fillups)
    .where(eq(fillups.vehicleId, vehicleId))
    .orderBy(asc(fillups.odometer), asc(fillups.date), asc(fillups.id))

  for (const u of recomputeDerived(rows)) {
    await tx.update(fillups)
      .set({ dolPerGallon: u.dolPerGallon, milesPerGallon: u.milesPerGallon, milesTravelled: u.milesTravelled })
      .where(eq(fillups.id, u.id))
  }
}
