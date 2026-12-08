import { db } from '@/db'
import { fillups } from '@/db/schema'
import { asc, inArray } from 'drizzle-orm'
import { Dashboard } from '@/components/Dashboard'
import { getCurrentUser } from '@/lib/current-user'
import { getActiveVehicleId, listGarageVehicles } from '@/lib/garage/access'
import { redirect } from 'next/navigation'

export default async function HomePage() {
  const user = await getCurrentUser()
  if (!user) return <Dashboard data={[]} vehicles={[]} />

  const activeId = await getActiveVehicleId(db, user.id)
  const vehicleList = (await listGarageVehicles(db, user.id)).map(v => ({ ...v, isActive: v.id === activeId }))
  if (vehicleList.length === 0) redirect('/garage?new=1')

  const vehicleIds = vehicleList.map(v => v.id)
  const data = vehicleIds.length
    ? await db.select().from(fillups).where(inArray(fillups.vehicleId, vehicleIds)).orderBy(asc(fillups.date))
    : []

  return <Dashboard data={data} vehicles={vehicleList} />
}
