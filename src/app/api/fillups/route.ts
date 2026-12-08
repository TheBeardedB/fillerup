import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { fillups } from '@/db/schema'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { recalcVehicleFillups } from '@/lib/recalc'
import { getCurrentUser } from '@/lib/current-user'
import { forbidden } from '@/lib/admin/http'
import { can, getActiveVehicleId, listReachableVehicles, vehicleAccess } from '@/lib/garage/access'

// GET /api/fillups
// ?latest=1            returns the most recent row (for entry form prev odo)
// ?vehicleId=X         filters by vehicle
// ?latest=1&vehicleId=X  most recent for that vehicle
export async function GET(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json([])

  const latest    = req.nextUrl.searchParams.get('latest')
  const vehicleIdParam = req.nextUrl.searchParams.get('vehicleId')
  const vehicleId = vehicleIdParam ? Number(vehicleIdParam) : null

  const userVehicleIds = (await listReachableVehicles(db, user.id)).map(v => v.id)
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
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { date, odometer, cost, gallons, vehicleId: bodyVehicleId } = body

  if (!date || !odometer || !cost || !gallons)
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // Resolve vehicleId: use provided, or fall back to active vehicle
  let vehicleId: number | null = bodyVehicleId != null ? Number(bodyVehicleId) : null
  vehicleId ??= await getActiveVehicleId(db, user.id)
  if (vehicleId == null) return NextResponse.json({ error: 'No vehicle selected' }, { status: 400 })
  const access = await vehicleAccess(db, user.id, vehicleId)
  if (!access) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  if (!can(access.level, 'log')) return forbidden()

  // Derived fields are filled in by the recalculation, which orders by odometer
  // so backdated entries and the rows after them get correct miles/MPG.
  const row = await db.transaction(async tx => {
    const [inserted] = await tx.insert(fillups).values({
      vehicleId: vehicleId!,
      createdBy: user.id,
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
