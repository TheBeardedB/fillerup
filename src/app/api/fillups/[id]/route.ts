import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { fillups } from '@/db/schema'
import { asc, eq } from 'drizzle-orm'
import { getCurrentUser } from '@/lib/current-user'
import { forbidden, notFound } from '@/lib/admin/http'
import { entryEditVerdict } from '@/lib/garage/access'
import { recalcVehicleFillups, type DbOrTx } from '@/lib/recalc'

async function findEditableFillup(id: number, userId: number) {
  if (!Number.isInteger(id)) return { verdict: 'not_found' as const, row: null }
  const [row] = await db
    .select({ id: fillups.id, vehicleId: fillups.vehicleId, createdBy: fillups.createdBy })
    .from(fillups)
    .where(eq(fillups.id, id))
  return { verdict: row ? await entryEditVerdict(db, userId, row) : 'not_found' as const, row }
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

  const { verdict, row } = await findEditableFillup(Number(params.id), user.id)
  if (verdict === 'not_found' || !row?.vehicleId) return notFound()
  if (verdict === 'forbidden') return forbidden('You can only change fill-ups you added')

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

  const { verdict, row } = await findEditableFillup(Number(params.id), user.id)
  if (verdict === 'not_found' || !row?.vehicleId) return notFound()
  if (verdict === 'forbidden') return forbidden('You can only change fill-ups you added')

  const vehicleId = row.vehicleId
  await db.transaction(async tx => {
    const firstBefore = await firstFillupId(tx, vehicleId)
    await tx.delete(fillups).where(eq(fillups.id, row.id))
    await resetFirstIfChanged(tx, vehicleId, firstBefore)
    await recalcVehicleFillups(vehicleId, tx)
  })

  return NextResponse.json({ fillups: await vehicleFillups(vehicleId) })
}
