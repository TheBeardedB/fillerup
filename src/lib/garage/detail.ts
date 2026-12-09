import { asc, count, eq } from 'drizzle-orm'
import type { db as appDb } from '@/db'
import { fillups, garageAccess, maintenance, users, type Fillup, type Maintenance } from '@/db/schema'
import { userLabel } from './access'

type Db = typeof appDb

export type FillupWithAuthor = Fillup & { addedBy: string | null }
export type ServiceWithAuthor = Maintenance & { addedBy: string | null }

/** A car's fill-ups by date, each with who added it (null for rows from before sharing). */
export async function listVehicleFillups(db: Db, vehicleId: number): Promise<FillupWithAuthor[]> {
  const rows = await db.select({ fillup: fillups, addedBy: userLabel }).from(fillups)
    .leftJoin(users, eq(users.id, fillups.createdBy))
    .where(eq(fillups.vehicleId, vehicleId))
    .orderBy(asc(fillups.date), asc(fillups.id))
  return rows.map(r => ({ ...r.fillup, addedBy: r.fillup.createdBy == null ? null : r.addedBy }))
}

function selectServiceWithAuthor(db: Db) {
  return db.select({ record: maintenance, addedBy: userLabel }).from(maintenance)
    .leftJoin(users, eq(users.id, maintenance.createdBy))
}

const withServiceAuthor = (r: { record: Maintenance; addedBy: string | null }): ServiceWithAuthor =>
  ({ ...r.record, addedBy: r.record.createdBy == null ? null : r.addedBy })

export async function listVehicleService(db: Db, vehicleId: number): Promise<ServiceWithAuthor[]> {
  const rows = await selectServiceWithAuthor(db)
    .where(eq(maintenance.vehicleId, vehicleId))
    .orderBy(asc(maintenance.date), asc(maintenance.id))
  return rows.map(withServiceAuthor)
}

export async function getServiceRecord(db: Db, id: number): Promise<ServiceWithAuthor | null> {
  const [row] = await selectServiceWithAuthor(db).where(eq(maintenance.id, id))
  return row ? withServiceAuthor(row) : null
}

/** Whether anyone besides the owner can use the garage; entry authors are only worth showing then. */
export async function garageIsShared(db: Db, garageId: number): Promise<boolean> {
  const [{ n }] = await db.select({ n: count() }).from(garageAccess).where(eq(garageAccess.garageId, garageId))
  return n > 0
}
