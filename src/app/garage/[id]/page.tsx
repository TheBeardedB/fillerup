import { notFound } from 'next/navigation'
import { db } from '@/db'
import { fillups, maintenance } from '@/db/schema'
import { eq, asc } from 'drizzle-orm'
import { VehicleDetail } from '@/components/VehicleDetail'
import { getCurrentUser } from '@/lib/current-user'
import { findAccessibleVehicle, getActiveVehicleId } from '@/lib/garage/access'

interface Props {
  params: { id: string }
}

export default async function VehicleDetailPage({ params }: Props) {
  const user = await getCurrentUser()
  if (!user) notFound()

  const id = Number(params.id)
  if (isNaN(id)) notFound()

  const [vehicle, activeId, data, serviceRecords] = await Promise.all([
    findAccessibleVehicle(db, user.id, id),
    getActiveVehicleId(db, user.id),
    db.select().from(fillups).where(eq(fillups.vehicleId, id)).orderBy(asc(fillups.date)),
    db.select().from(maintenance).where(eq(maintenance.vehicleId, id)).orderBy(asc(maintenance.date)),
  ])

  if (!vehicle) notFound()

  return <VehicleDetail vehicle={{ ...vehicle, isActive: vehicle.id === activeId }} data={data} serviceRecords={serviceRecords} />
}
