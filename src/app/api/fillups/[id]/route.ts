import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { fillups, vehicles } from '@/db/schema'
import { and, asc, eq } from 'drizzle-orm'
import { getCurrentUser } from '@/lib/current-user'
import { inUserGarage } from '@/lib/garage/access'
import { recalcVehicleFillups, type DbOrTx } from '@/lib/recalc'

async function findAccessibleFillup(id: number, userId: number) {
  if (!Number.isInteger(id)) return null
  const [row] = await db
    .select({ id: fillups.id, vehicleId: fillups.vehicleId })
    .from(fillups)
    .innerJoin(vehicles, eq(vehicles.id, fillups.vehicleId))
    .where(and(eq(fillups.id, id), inUserGarage(db, userId)))
    .limit(1)
  return row ?? null
}

function vehicleFillups(vehicleId: number) {
  return db.select().from(fillups).where(eq(fillups.vehicleId, vehicleId)).orderBy(asc(fillups.date))
}

// Lowest-odometer fill-up: recalc keeps its stored milesTravelled, so when a
// different row becomes first we must clear it (its old value referenced a row
// that is no longer before it).
async function firstFillupId(tx: DbOrTx, vehicleId: number) {
  const [first] = await tx.select({ id: fillups.id }).from(fillups)
    .where(eq(fillups.vehicleId, vehicleId))
    .orderBy(asc(fillups.odometer), asc(fillups.date), asc(fillups.id))
    .limit(1)
  return first?.id ?? null
}

async function resetFirstIfChanged(tx: DbOrTx, vehicleId: number, firstBefore: number | null) {
  const firstAfter = await firstFillupId(tx, vehicleId)
  if (firstAfter != null && firstAfter !== firstBefore)
    await tx.update(fillups).set({ milesTravelled: null }).where(eq(fillups.id, firstAfter))
}

const positive = (v: unknown) => {
  const n = Number(v)
  return v !== '' && v != null && Number.isFinite(n) && n > 0
}

// PATCH /api/fillups/:id — edit date/odometer/cost/gallons.
// Returns the vehicle's full fill-up list, since derived values of other rows may change.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const row = await findAccessibleFillup(Number(params.id), user.id)
  if (!row || row.vehicleId == null) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { date, odometer, cost, gallons } = await req.json()

  if (date !== undefined && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)))
    return NextResponse.json({ error: 'Invalid date' }, { status: 400 })
  for (const [k, v] of Object.entries({ odometer, cost, gallons }))
    if (v !== undefined && !positive(v))
      return NextResponse.json({ error: `Invalid ${k}` }, { status: 400 })

  if ([date, odometer, cost, gallons].every(v => v === undefined))
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })

  const vehicleId = row.vehicleId
  await db.transaction(async tx => {
    const firstBefore = await firstFillupId(tx, vehicleId)
    await tx.update(fillups).set({
      ...(date     !== undefined && { date }),
      ...(odometer !== undefined && { odometer: String(odometer) }),
      ...(cost     !== undefined && { cost:     String(cost) }),
      ...(gallons  !== undefined && { gallons:  String(gallons) }),
    }).where(eq(fillups.id, row.id))
    await resetFirstIfChanged(tx, vehicleId, firstBefore)
    await recalcVehicleFillups(vehicleId, tx)
  })

  return NextResponse.json({ fillups: await vehicleFillups(vehicleId) })
}

// DELETE /api/fillups/:id — returns the vehicle's recalculated fill-up list.
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const row = await findAccessibleFillup(Number(params.id), user.id)
  if (!row || row.vehicleId == null) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const vehicleId = row.vehicleId
  await db.transaction(async tx => {
    const firstBefore = await firstFillupId(tx, vehicleId)
    await tx.delete(fillups).where(eq(fillups.id, row.id))
    await resetFirstIfChanged(tx, vehicleId, firstBefore)
    await recalcVehicleFillups(vehicleId, tx)
  })

  return NextResponse.json({ fillups: await vehicleFillups(vehicleId) })
}
