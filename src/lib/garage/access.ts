import { and, asc, count, eq, inArray } from 'drizzle-orm'
import type { db as appDb } from '@/db'
import { garageMembers, garages, users, vehicles, type Vehicle } from '@/db/schema'

type Db = typeof appDb

export type VehicleWithActive = Vehicle & { isActive: boolean }
export type DeleteVerdict = 'ok' | 'not_allowed' | 'last_vehicle'

/** The only rule for which cars a user can reach: cars in the garage they belong to. Join `vehicles` to use it. */
export function inUserGarage(db: Db, userId: number) {
  const garageIds = db.select({ id: garageMembers.garageId }).from(garageMembers).where(eq(garageMembers.userId, userId))
  return inArray(vehicles.garageId, garageIds)
}

export async function getGarageId(db: Db, userId: number): Promise<number> {
  const [member] = await db.select({ garageId: garageMembers.garageId }).from(garageMembers)
    .where(eq(garageMembers.userId, userId))
  if (!member) throw new Error(`User ${userId} has no garage`)
  return member.garageId
}

export async function listGarageVehicles(db: Db, userId: number): Promise<Vehicle[]> {
  return db.select().from(vehicles).where(inUserGarage(db, userId)).orderBy(asc(vehicles.name), asc(vehicles.id))
}

export async function findAccessibleVehicle(db: Db, userId: number, vehicleId: number): Promise<Vehicle | null> {
  const [vehicle] = await db.select().from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), inUserGarage(db, userId)))
  return vehicle ?? null
}

/** The car's owner or the garage creator may delete it, but never the garage's last car. */
export async function canDeleteVehicle(db: Db, userId: number, vehicle: Vehicle): Promise<DeleteVerdict> {
  const [garage] = await db.select({ createdBy: garages.createdBy }).from(garages).where(eq(garages.id, vehicle.garageId))
  if (vehicle.userId !== userId && garage?.createdBy !== userId) return 'not_allowed'
  const [{ n }] = await db.select({ n: count() }).from(vehicles).where(eq(vehicles.garageId, vehicle.garageId))
  return n <= 1 ? 'last_vehicle' : 'ok'
}

/** The user's chosen car if it is still in their garage, else the garage's first car by name. */
export async function getActiveVehicleId(db: Db, userId: number): Promise<number | null> {
  const [user] = await db.select({ activeVehicleId: users.activeVehicleId }).from(users).where(eq(users.id, userId))
  if (user?.activeVehicleId && await findAccessibleVehicle(db, userId, user.activeVehicleId)) {
    return user.activeVehicleId
  }
  const [first] = await db.select({ id: vehicles.id }).from(vehicles).where(inUserGarage(db, userId))
    .orderBy(asc(vehicles.name), asc(vehicles.id)).limit(1)
  return first?.id ?? null
}

export async function setActiveVehicle(db: Db, userId: number, vehicleId: number): Promise<boolean> {
  if (!await findAccessibleVehicle(db, userId, vehicleId)) return false
  await db.update(users).set({ activeVehicleId: vehicleId }).where(eq(users.id, userId))
  return true
}
