import { and, asc, eq, isNull, notExists, sql } from 'drizzle-orm'
import type { db as appDb } from '@/db'
import { garageAccess, garageAccessLevelEnum, garages, users, type GarageAccessLevel } from '@/db/schema'
import { can, garageLevel, userLabel } from './access'

type Db = typeof appDb

export type AccessEntry = { userId: number; label: string; level: GarageAccessLevel; disabled: boolean }
export type Change = 'ok' | 'not_found' | 'not_manager' | 'owner_only'

export const isAccessLevel = (value: unknown): value is GarageAccessLevel =>
  (garageAccessLevelEnum.enumValues as readonly unknown[]).includes(value)

async function actorRights(db: Db, actorId: number, garageId: number) {
  const level = await garageLevel(db, actorId, garageId)
  return { reachable: level !== null, manages: level !== null && can(level, 'manageAccess'), owns: level === 'own' }
}

async function currentLevel(db: Db, garageId: number, userId: number): Promise<GarageAccessLevel | null> {
  const [row] = await db.select({ level: garageAccess.level }).from(garageAccess)
    .where(and(eq(garageAccess.garageId, garageId), eq(garageAccess.userId, userId)))
  return row?.level ?? null
}

export async function listAccess(db: Db, actorId: number, garageId: number): Promise<AccessEntry[] | null> {
  if (!(await actorRights(db, actorId, garageId)).manages) return null
  return db.select({ userId: users.id, label: userLabel, level: garageAccess.level, disabled: sql<boolean>`${users.disabledAt} IS NOT NULL` })
    .from(garageAccess)
    .innerJoin(users, eq(users.id, garageAccess.userId))
    .where(eq(garageAccess.garageId, garageId))
    .orderBy(sql`lower(${userLabel})`, asc(users.id))
}

function grantableTo(db: Db, garageId: number) {
  return and(
    isNull(users.disabledAt),
    notExists(db.select().from(garages).where(and(eq(garages.id, garageId), eq(garages.ownerId, users.id)))),
    notExists(db.select().from(garageAccess).where(and(eq(garageAccess.garageId, garageId), eq(garageAccess.userId, users.id)))),
  )
}

export async function listGrantableUsers(db: Db, actorId: number, garageId: number): Promise<{ id: number; label: string }[]> {
  if (!(await actorRights(db, actorId, garageId)).manages) return []
  return db.select({ id: users.id, label: userLabel }).from(users)
    .where(grantableTo(db, garageId))
    .orderBy(sql`lower(${userLabel})`, asc(users.id))
}

// Managers handle View and Log users; only the owner grants Manage or touches a manager.

export async function grantAccess(
  db: Db, actorId: number, garageId: number, userId: number, level: GarageAccessLevel,
): Promise<Change | 'not_grantable'> {
  const actor = await actorRights(db, actorId, garageId)
  if (!actor.reachable) return 'not_found'
  if (!actor.manages) return 'not_manager'
  if (level === 'manage' && !actor.owns) return 'owner_only'
  const [grantable] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), grantableTo(db, garageId)))
  if (!grantable) return 'not_grantable'
  const inserted = await db.insert(garageAccess).values({ garageId, userId, level, grantedBy: actorId })
    .onConflictDoNothing().returning({ userId: garageAccess.userId })
  return inserted.length ? 'ok' : 'not_grantable'
}

export async function changeAccess(db: Db, actorId: number, garageId: number, userId: number, level: GarageAccessLevel): Promise<Change> {
  const actor = await actorRights(db, actorId, garageId)
  if (!actor.reachable) return 'not_found'
  if (!actor.manages) return 'not_manager'
  const current = await currentLevel(db, garageId, userId)
  if (!current) return 'not_found'
  if ((current === 'manage' || level === 'manage') && !actor.owns) return 'owner_only'
  await db.update(garageAccess).set({ level })
    .where(and(eq(garageAccess.garageId, garageId), eq(garageAccess.userId, userId)))
  return 'ok'
}

export async function removeAccess(db: Db, actorId: number, garageId: number, userId: number): Promise<Change> {
  const actor = await actorRights(db, actorId, garageId)
  if (!actor.reachable) return 'not_found'
  if (!actor.manages) return 'not_manager'
  const current = await currentLevel(db, garageId, userId)
  if (!current) return 'not_found'
  if (current === 'manage' && !actor.owns) return 'owner_only'
  await db.delete(garageAccess).where(and(eq(garageAccess.garageId, garageId), eq(garageAccess.userId, userId)))
  return 'ok'
}

/** Anyone with access can leave; the owner has no access row, so they get not_found. */
export async function leaveGarage(db: Db, userId: number, garageId: number): Promise<'ok' | 'not_found'> {
  const deleted = await db.delete(garageAccess)
    .where(and(eq(garageAccess.garageId, garageId), eq(garageAccess.userId, userId)))
    .returning({ userId: garageAccess.userId })
  return deleted.length ? 'ok' : 'not_found'
}
