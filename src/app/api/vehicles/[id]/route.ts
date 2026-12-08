import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { vehicles } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { encryptPlate } from '@/lib/crypto'
import { getCurrentUser } from '@/lib/current-user'
import { canDeleteVehicle, findAccessibleVehicle, getActiveVehicleId, setActiveVehicle, type DeleteVerdict } from '@/lib/garage/access'

const DELETE_REFUSALS: Record<Exclude<DeleteVerdict, 'ok'>, { error: string; status: number }> = {
  not_allowed:  { error: 'Only the owner or the garage creator can delete this car', status: 403 },
  last_vehicle: { error: 'Cannot delete the only vehicle', status: 400 },
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id   = Number(params.id)
  if (!await findAccessibleVehicle(db, user.id, id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await req.json()

  if (body.isActive) {
    await setActiveVehicle(db, user.id, id)
  } else {
    const { name, year, make, model, color, licensePlate, initialMileage,
            vehicleType, engineType, oilType, tireSize, oilFilters, trimLevel } = body
    const normalizedPlate = typeof licensePlate === 'string' ? licensePlate.trim() : undefined
    let encryptedPlate: string | undefined
    if (normalizedPlate) {
      try {
        encryptedPlate = encryptPlate(normalizedPlate)
      } catch (err) {
        console.error('[vehicles] failed to encrypt license plate on update', err)
        return NextResponse.json({ error: 'License plate encryption is not configured correctly on the server.' }, { status: 500 })
      }
    }

    await db.update(vehicles).set({
      ...(name           !== undefined && { name }),
      ...(year           !== undefined && { year: year ? Number(year) : null }),
      ...(make           !== undefined && { make:  make  || null }),
      ...(model          !== undefined && { model: model || null }),
      ...(trimLevel      !== undefined && { trimLevel: trimLevel || null }),
      ...(color          !== undefined && { color: color || null }),
      ...(encryptedPlate !== undefined && { licensePlate: encryptedPlate }),
      ...(initialMileage !== undefined && { initialMileage: initialMileage ? Number(initialMileage) : null }),
      ...(vehicleType    !== undefined && { vehicleType: vehicleType || null }),
      ...(engineType     !== undefined && { engineType:  engineType  || null }),
      ...(oilType        !== undefined && { oilType:     oilType     || null }),
      ...(tireSize       !== undefined && { tireSize:    tireSize    || null }),
      ...(oilFilters     !== undefined && { oilFilters:  oilFilters  || null }),
    }).where(eq(vehicles.id, id))
  }

  const updated = await findAccessibleVehicle(db, user.id, id)
  if (!updated) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    ...updated,
    licensePlate: updated.licensePlate ? true : null,
    isActive: updated.id === await getActiveVehicleId(db, user.id),
  })
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const vehicle = await findAccessibleVehicle(db, user.id, Number(params.id))
  if (!vehicle) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const verdict = await canDeleteVehicle(db, user.id, vehicle)
  if (verdict !== 'ok') {
    const { error, status } = DELETE_REFUSALS[verdict]
    return NextResponse.json({ error }, { status })
  }

  await db.delete(vehicles).where(eq(vehicles.id, vehicle.id))
  return NextResponse.json({ ok: true })
}
