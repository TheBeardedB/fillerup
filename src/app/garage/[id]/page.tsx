import { notFound } from 'next/navigation'
import { db } from '@/db'
import { VehicleDetail } from '@/components/VehicleDetail'
import { getCurrentUser } from '@/lib/current-user'
import { getActiveVehicleId, vehicleAccess } from '@/lib/garage/access'
import { garageIsShared, listVehicleFillups, listVehicleService } from '@/lib/garage/detail'

interface Props {
  params: { id: string }
}

export default async function VehicleDetailPage({ params }: Props) {
  const user = await getCurrentUser()
  if (!user) notFound()

  const id = Number(params.id)
  if (isNaN(id)) notFound()

  const [access, activeId, data, serviceRecords] = await Promise.all([
    vehicleAccess(db, user.id, id),
    getActiveVehicleId(db, user.id),
    listVehicleFillups(db, id),
    listVehicleService(db, id),
  ])

  if (!access) notFound()
  const { vehicle } = access

  const viewer = { userId: user.id, level: access.level, shared: await garageIsShared(db, vehicle.garageId) }
  return (
    <VehicleDetail
      vehicle={{ ...vehicle, isActive: vehicle.id === activeId }}
      data={data}
      serviceRecords={serviceRecords}
      viewer={viewer}
    />
  )
}
