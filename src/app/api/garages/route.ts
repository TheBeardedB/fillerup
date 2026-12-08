import { NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { getGarageOverview } from '@/lib/garage/overview'

// GET: the garage page's data. License plates are reduced to "has a plate".
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const overview = await getGarageOverview(db, user.id)
  const hidePlate = <T extends { licensePlate: string | null }>(car: T) => ({ ...car, licensePlate: car.licensePlate ? true : null })
  return NextResponse.json({
    active: overview.active && hidePlate(overview.active),
    own: { ...overview.own, cars: overview.own.cars.map(hidePlate) },
    shared: overview.shared.map(g => ({ ...g, cars: g.cars.map(hidePlate) })),
  })
}
