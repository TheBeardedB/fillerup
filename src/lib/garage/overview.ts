import { and, asc, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { db as appDb } from '@/db'
import { fillups, garageAccess, garages, maintenance, users, type GarageAccessLevel } from '@/db/schema'
import { getActiveVehicleId, getOwnGarageId, listReachableVehicles, userLabel, type VehicleWithLevel } from './access'

type Db = typeof appDb

export type CarStats = { fillupCount: number; avgMpg: number | null; milesSinceOilChange: number | null }
export type GarageCar = VehicleWithLevel & { fillupCount: number }
export type SharedGarage = { garageId: number; ownerLabel: string; level: GarageAccessLevel; cars: GarageCar[] }
export type GarageOverview = {
  active: (VehicleWithLevel & CarStats) | null
  own: { garageId: number; accessCount: number; cars: GarageCar[] }
  shared: SharedGarage[]
}

async function carStats(db: Db, vehicleId: number): Promise<CarStats> {
  const [totals] = await db.select({
    fillupCount: count(),
    lastOdometer: sql<string | null>`max(${fillups.odometer})`,
    miles: sql<string | null>`sum(${fillups.milesTravelled}) filter (where ${fillups.milesPerGallon} is not null)`,
    gallons: sql<string | null>`sum(${fillups.gallons}) filter (where ${fillups.milesPerGallon} is not null)`,
  }).from(fillups).where(eq(fillups.vehicleId, vehicleId))
  const [oilChange] = await db.select({ odometer: maintenance.odometer }).from(maintenance)
    .where(and(eq(maintenance.vehicleId, vehicleId), eq(maintenance.type, 'oil_change'), isNotNull(maintenance.odometer)))
    .orderBy(desc(maintenance.date), desc(maintenance.id)).limit(1)

  const gallons = Number(totals.gallons ?? 0)
  return {
    fillupCount: totals.fillupCount,
    avgMpg: gallons > 0 ? Number(totals.miles) / gallons : null,
    milesSinceOilChange: totals.lastOdometer != null && oilChange?.odometer != null
      // An oil change logged past the last fill-up means no miles since it yet, not negative miles.
      ? Math.max(0, Number(totals.lastOdometer) - Number(oilChange.odometer))
      : null,
  }
}

/** Everything the garage page shows: the active car with stats, the user's garage, and garages shared with them. */
export async function getGarageOverview(db: Db, userId: number): Promise<GarageOverview> {
  const [ownGarageId, reachable, activeId, sharedRows] = await Promise.all([
    getOwnGarageId(db, userId),
    listReachableVehicles(db, userId),
    getActiveVehicleId(db, userId),
    db.select({ garageId: garageAccess.garageId, level: garageAccess.level, ownerLabel: userLabel })
      .from(garageAccess)
      .innerJoin(garages, eq(garages.id, garageAccess.garageId))
      .innerJoin(users, eq(users.id, garages.ownerId))
      .where(eq(garageAccess.userId, userId))
      .orderBy(sql`lower(${userLabel})`, asc(garageAccess.garageId)),
  ])
  const [{ accessCount }] = await db.select({ accessCount: count() }).from(garageAccess).where(eq(garageAccess.garageId, ownGarageId))
  const counts = reachable.length
    ? await db.select({ vehicleId: fillups.vehicleId, n: count() }).from(fillups)
      .where(inArray(fillups.vehicleId, reachable.map(c => c.id))).groupBy(fillups.vehicleId)
    : []
  const cars = reachable.map(c => ({ ...c, fillupCount: counts.find(r => r.vehicleId === c.id)?.n ?? 0 }))

  const activeCar = reachable.find(c => c.id === activeId)
  return {
    active: activeCar ? { ...activeCar, ...await carStats(db, activeCar.id) } : null,
    own: { garageId: ownGarageId, accessCount, cars: cars.filter(c => c.garageId === ownGarageId) },
    shared: sharedRows.map(g => ({ ...g, cars: cars.filter(c => c.garageId === g.garageId) })),
  }
}
