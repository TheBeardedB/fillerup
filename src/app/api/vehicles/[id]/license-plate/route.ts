import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { decryptPlate } from '@/lib/crypto'
import { getCurrentUser } from '@/lib/current-user'
import { findAccessibleVehicle } from '@/lib/garage/access'

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const v = await findAccessibleVehicle(db, user.id, Number(params.id))

  if (!v?.licensePlate) return NextResponse.json({ plate: null })

  return NextResponse.json({ plate: decryptPlate(v.licensePlate) })
}
