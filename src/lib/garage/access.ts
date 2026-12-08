import { and, asc, count, desc, eq, getTableColumns, inArray, isNotNull, or, sql } from 'drizzle-orm'
import type { db as appDb } from '@/db'
import { garageAccess, garages, users, vehicles, type Vehicle } from '@/db/schema'

type Db = typeof appDb

export type AccessLevel = 'own' | 'manage' | 'log' | 'view'
export type Action = 'view' | 'revealPlate' | 'log' | 'editAnyEntry' | 'manageCars' | 'manageAccess'
export type VehicleWithLevel = Vehicle & { level: AccessLevel; ownerLabel: string }
export type VehicleWithActive = Vehicle & { isActive: boolean }
export type DeleteVerdict = 'ok' | 'not_allowed' | 'last_vehicle'

const RANK: Record<AccessLevel, number> = { view: 0, log: 1, manage: 2, own: 3 }
const MINIMUM: Record<Action, AccessLevel> = {
  view: 'view', revealPlate: 'log', log: 'log', editAnyEntry: 'manage', manageCars: 'manage', manageAccess: 'manage',
}

export function can(level: AccessLevel, action: Action): boolean {
  return RANK[level] >= RANK[MINIMUM[action]]
}

/** Log users edit only what they added; rows with no recorded adder are nobody's own. */
export function canEditEntry(level: AccessLevel, userId: number, createdBy: number | null): boolean {
  return can(level, 'editAnyEntry') || (can(level, 'log') && createdBy === userId)
}

/**
 * How one user sees another: the display name, or a masked email (n•••@example.com) when the name is
 * empty, because every user can see these labels.
 */
export const userLabel = sql<string>`coalesce(
  nullif(${users.name}, ''),
  left(${users.email}, 1) || '•••@' || split_part(${users.email}, '@', 2),
  ''
)`

/** The only rule for which cars a user can reach: their own garage's, and those of garages shared with them. */
export function inReachableGarage(db: Db, userId: number) {
  return or(
    inArray(vehicles.garageId, db.select({ id: garages.id }).from(garages).where(eq(garages.ownerId, userId))),
    inArray(vehicles.garageId, db.select({ id: garageAccess.garageId }).from(garageAccess).where(eq(garageAccess.userId, userId))),
  )
}

export async function getOwnGarageId(db: Db, userId: number): Promise<number> {
  const [garage] = await db.select({ id: garages.id }).from(garages).where(eq(garages.ownerId, userId))
  if (!garage) throw new Error(`User ${userId} has no garage`)
  return garage.id
}

export async function garageLevel(db: Db, userId: number, garageId: number): Promise<AccessLevel | null> {
  const [garage] = await db.select({ ownerId: garages.ownerId, level: garageAccess.level }).from(garages)
    .leftJoin(garageAccess, and(eq(garageAccess.garageId, garages.id), eq(garageAccess.userId, userId)))
    .where(eq(garages.id, garageId))
  if (!garage) return null
  return garage.ownerId === userId ? 'own' : garage.level
}

/** Every car the user can reach, with their level on it: own garage first, then shared, each by car name. */
export async function listReachableVehicles(db: Db, userId: number): Promise<VehicleWithLevel[]> {
  const isOwn = sql<boolean>`${garages.ownerId} = ${userId}`
  const rows = await db.select({ ...getTableColumns(vehicles), isOwn, level: garageAccess.level, ownerLabel: userLabel })
    .from(vehicles)
    .innerJoin(garages, eq(garages.id, vehicles.garageId))
    .innerJoin(users, eq(users.id, garages.ownerId))
    .leftJoin(garageAccess, and(eq(garageAccess.garageId, vehicles.garageId), eq(garageAccess.userId, userId)))
    .where(or(eq(garages.ownerId, userId), isNotNull(garageAccess.userId)))
    .orderBy(desc(isOwn), asc(vehicles.name), asc(vehicles.id))
  return rows.map(({ isOwn, level, ...car }) => ({ ...car, level: isOwn ? 'own' : level! }))
}

export async function vehicleAccess(db: Db, userId: number, vehicleId: number): Promise<{ vehicle: Vehicle; level: AccessLevel } | null> {
  const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, vehicleId))
  if (!vehicle) return null
  const level = await garageLevel(db, userId, vehicle.garageId)
  return level ? { vehicle, level } : null
}

/** Manage and Own may delete a car, but never the last one in its garage. */
export async function canDeleteVehicle(db: Db, userId: number, vehicle: Vehicle): Promise<DeleteVerdict> {
  const level = await garageLevel(db, userId, vehicle.garageId)
  if (!level || !can(level, 'manageCars')) return 'not_allowed'
  const [{ n }] = await db.select({ n: count() }).from(vehicles).where(eq(vehicles.garageId, vehicle.garageId))
  return n <= 1 ? 'last_vehicle' : 'ok'
}

/** The user's chosen car while they can still log to it, else the first car in their own garage by name. */
export async function getActiveVehicleId(db: Db, userId: number): Promise<number | null> {
  const [user] = await db.select({ activeVehicleId: users.activeVehicleId }).from(users).where(eq(users.id, userId))
  if (user?.activeVehicleId) {
    const access = await vehicleAccess(db, userId, user.activeVehicleId)
    if (access && can(access.level, 'log')) return user.activeVehicleId
  }
  const [first] = await db.select({ id: vehicles.id }).from(vehicles)
    .innerJoin(garages, eq(garages.id, vehicles.garageId))
    .where(eq(garages.ownerId, userId))
    .orderBy(asc(vehicles.name), asc(vehicles.id)).limit(1)
  return first?.id ?? null
}

export async function setActiveVehicle(db: Db, userId: number, vehicleId: number): Promise<boolean> {
  const access = await vehicleAccess(db, userId, vehicleId)
  if (!access || !can(access.level, 'log')) return false
  await db.update(users).set({ activeVehicleId: vehicleId }).where(eq(users.id, userId))
  return true
}
