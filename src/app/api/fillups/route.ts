import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { fillups, vehicles } from '@/db/schema'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { recalcVehicleFillups } from '@/lib/recalc'
import { getOrCreateCurrentUser } from '@/lib/current-user'

// GET /api/fillups
// ?latest=1            returns the most recent row (for entry form prev odo)
// ?vehicleId=X         filters by vehicle
// ?latest=1&vehicleId=X  most recent for that vehicle
export async function GET(req: NextRequest) {
  const user = await getOrCreateCurrentUser()
  if (!user) return NextResponse.json([])

  const latest    = req.nextUrl.searchParams.get('latest')
  const vehicleIdParam = req.nextUrl.searchParams.get('vehicleId')
  const vehicleId = vehicleIdParam ? Number(vehicleIdParam) : null

  const userVehicles = await db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.userId, user.id))
  const userVehicleIds = userVehicles.map(v => v.id)
  if (userVehicleIds.length === 0) return NextResponse.json(latest ? {} : [])

  if (latest) {
    const query = db.select().from(fillups).where(inArray(fillups.vehicleId, userVehicleIds)).orderBy(desc(fillups.date)).limit(1)
    const rows = vehicleId != null
      ? await db.select().from(fillups).where(and(eq(fillups.vehicleId, vehicleId), inArray(fillups.vehicleId, userVehicleIds))).orderBy(desc(fillups.date)).limit(1)
      : await query
    return NextResponse.json(rows[0] ?? {})
  }

  const rows = vehicleId != null
    ? await db.select().from(fillups).where(and(eq(fillups.vehicleId, vehicleId), inArray(fillups.vehicleId, userVehicleIds))).orderBy(asc(fillups.date))
    : await db.select().from(fillups).where(inArray(fillups.vehicleId, userVehicleIds)).orderBy(asc(fillups.date))

  return NextResponse.json(rows)
}

// POST /api/fillups — single entry (auth required)
export async function POST(req: NextRequest) {
  const user = await getOrCreateCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { date, odometer, cost, gallons, vehicleId: bodyVehicleId } = body

  if (!date || !odometer || !cost || !gallons)
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // Resolve vehicleId: use provided, or fall back to active vehicle
  let vehicleId: number | null = bodyVehicleId != null ? Number(bodyVehicleId) : null
  if (vehicleId == null) {
    const active = await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.userId, user.id), eq(vehicles.isActive, true)))
      .limit(1)
    vehicleId = active[0]?.id ?? null
  }
  if (vehicleId == null) return NextResponse.json({ error: 'No vehicle selected' }, { status: 400 })

  const [ownedVehicle] = await db
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.userId, user.id)))
    .limit(1)
  if (!ownedVehicle) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })

  // Derived fields are filled in by the recalculation, which orders by odometer
  // so backdated entries and the rows after them get correct miles/MPG.
  const row = await db.transaction(async tx => {
    const [inserted] = await tx.insert(fillups).values({
      vehicleId: vehicleId!,
      date,
      odometer: String(odometer),
      cost:     String(cost),
      gallons:  String(gallons),
    }).returning({ id: fillups.id })
    await recalcVehicleFillups(vehicleId!, tx)
    const [fresh] = await tx.select().from(fillups).where(eq(fillups.id, inserted.id))
    return fresh
  })

  return NextResponse.json(row, { status: 201 })
}
