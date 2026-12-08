import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { decryptPlate } from '@/lib/crypto'
import { getCurrentUser } from '@/lib/current-user'
import { forbidden, notFound } from '@/lib/admin/http'
import { can, vehicleAccess } from '@/lib/garage/access'

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const access = await vehicleAccess(db, user.id, Number(params.id))
  if (!access) return notFound()
  if (!can(access.level, 'revealPlate')) return forbidden()
  const v = access.vehicle

  if (!v?.licensePlate) return NextResponse.json({ plate: null })

  return NextResponse.json({ plate: decryptPlate(v.licensePlate) })
}
