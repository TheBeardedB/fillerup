import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { vehicles, fillups } from '@/db/schema'
import { inArray } from 'drizzle-orm'
import { encryptPlate } from '@/lib/crypto'
import { getCurrentUser } from '@/lib/current-user'
import { getActiveVehicleId, getGarageId, listGarageVehicles, setActiveVehicle } from '@/lib/garage/access'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json([])

  const allVehicles = await listGarageVehicles(db, user.id)
  const activeId = await getActiveVehicleId(db, user.id)

  const vehicleIds = allVehicles.map(v => v.id)
  const allFillups = vehicleIds.length
    ? await db.select({ vehicleId: fillups.vehicleId }).from(fillups).where(inArray(fillups.vehicleId, vehicleIds))
    : []

  const countMap = new Map<number, number>()
  for (const f of allFillups) {
    if (f.vehicleId != null) countMap.set(f.vehicleId, (countMap.get(f.vehicleId) ?? 0) + 1)
  }

  // Never expose the raw (encrypted) plate value — revealed via separate auth-gated endpoint
  return NextResponse.json(allVehicles.map(v => ({
    ...v,
    licensePlate: v.licensePlate ? true : null, // just signals "plate exists"
    fillupCount: countMap.get(v.id) ?? 0,
    isActive: v.id === activeId,
  })))
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { name, year, make, model, color, licensePlate, initialMileage,
          vehicleType, engineType, oilType, tireSize, oilFilters, trimLevel } = body
  if (!name) return NextResponse.json({ error: 'Name required' }, { status: 400 })
  const normalizedPlate = typeof licensePlate === 'string' ? licensePlate.trim() : ''

  const hadActiveVehicle = await getActiveVehicleId(db, user.id) !== null

  let encryptedPlate: string | null = null
  if (normalizedPlate) {
    try {
      encryptedPlate = encryptPlate(normalizedPlate)
    } catch (err) {
      console.error('[vehicles] failed to encrypt license plate', err)
      return NextResponse.json({ error: 'License plate encryption is not configured correctly on the server.' }, { status: 500 })
    }
  }

  const [row] = await db.insert(vehicles).values({
    userId: user.id,
    garageId: await getGarageId(db, user.id),
    name,
    year:           year           ? Number(year)           : null,
    make:           make           || null,
    model:          model          || null,
    trimLevel:      trimLevel      || null,
    color:          color          || null,
    licensePlate:   encryptedPlate,
    initialMileage: initialMileage ? Number(initialMileage) : null,
    vehicleType:    vehicleType    || null,
    engineType:     engineType     || null,
    oilType:        oilType        || null,
    tireSize:       tireSize       || null,
    oilFilters:     oilFilters     || null,
  }).returning()

  if (!hadActiveVehicle) await setActiveVehicle(db, user.id, row.id)

  return NextResponse.json({ ...row, isActive: !hadActiveVehicle }, { status: 201 })
}
