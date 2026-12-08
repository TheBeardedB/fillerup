import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { db as appDb } from '@/db'
import { invites, users } from '@/db/schema'
import { generateInviteToken } from '@/lib/identity/tokens'
import { inviteStatus, type CreateInviteInput, type InviteStatus } from './validate'
import { UnknownUserError } from './errors'

type Db = typeof appDb

export type AdminInvite = {
  id: number
  note: string | null
  userId: number | null
  userName: string | null
  createdAt: Date
  expiresAt: Date
  usedAt: Date | null
  usedByName: string | null
  revokedAt: Date | null
  status: InviteStatus
}

export type AdminUser = {
  id: number
  name: string | null
  email: string | null
  isAdmin: boolean
  disabledAt: Date | null
  createdAt: Date
  lastSignInAt: Date | null
  providers: string[]
  vehicleCount: number
}

/** Creates an invite and returns the raw token. Only its hash is stored, so this is the only time it's available. */
export async function createInvite(
  db: Db,
  input: CreateInviteInput & { createdBy: number },
  now: Date,
): Promise<{ id: number; token: string }> {
  if (input.userId != null) {
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1)
    if (!u) throw new UnknownUserError(input.userId)
  }
  const { token, tokenHash } = generateInviteToken()
  const expiresAt = new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000)
  const [row] = await db.insert(invites).values({
    tokenHash, note: input.note, userId: input.userId, createdBy: input.createdBy, createdAt: now, expiresAt,
  }).returning({ id: invites.id })
  return { id: row.id, token }
}

export async function listInvites(db: Db, now: Date): Promise<AdminInvite[]> {
  const usedBy = alias(users, 'used_by_user')
  const claimFor = alias(users, 'claim_user')
  const rows = await db.select({
    id: invites.id, note: invites.note, userId: invites.userId, userName: claimFor.name,
    createdAt: invites.createdAt, expiresAt: invites.expiresAt,
    usedAt: invites.usedAt, usedByName: usedBy.name, revokedAt: invites.revokedAt,
  }).from(invites)
    .leftJoin(usedBy, eq(usedBy.id, invites.usedBy))
    .leftJoin(claimFor, eq(claimFor.id, invites.userId))
    .orderBy(desc(invites.createdAt), desc(invites.id))
  return rows.map(r => ({ ...r, status: inviteStatus(r, now) }))
}

/** Revokes an unused, unrevoked invite. Returns false if there was nothing to revoke. */
export async function revokeInvite(db: Db, id: number, now: Date): Promise<boolean> {
  const rows = await db.update(invites).set({ revokedAt: now })
    .where(and(eq(invites.id, id), isNull(invites.usedAt), isNull(invites.revokedAt)))
    .returning({ id: invites.id })
  return rows.length > 0
}

export async function listUsers(db: Db): Promise<AdminUser[]> {
  const rows = await db.select({
    id: users.id, name: users.name, email: users.email, isAdmin: users.isAdmin,
    disabledAt: users.disabledAt, createdAt: users.createdAt,
    // Correlated subqueries spelled with explicit table names: drizzle renders bare column
    // refs unqualified inside sql``, which would bind "id" to the inner table.
    lastSignInAt: sql<Date | null>`(SELECT max(a.last_used_at) FROM accounts a WHERE a.user_id = "users"."id")`,
    providers: sql<string[] | null>`(SELECT array_agg(a.provider ORDER BY a.provider) FROM accounts a WHERE a.user_id = "users"."id")`,
    vehicleCount: sql<number>`(
      SELECT count(*)::int FROM vehicles v JOIN garages g ON g.id = v.garage_id WHERE g.owner_id = "users"."id")`,
  }).from(users).orderBy(asc(users.id))
  return rows.map(r => ({
    ...r,
    lastSignInAt: r.lastSignInAt ? new Date(r.lastSignInAt) : null,
    providers: r.providers ?? [],
  }))
}

/** Sets or clears disabled_at. Users are never deleted. Returns false if the user doesn't exist. */
export async function setUserDisabled(db: Db, id: number, disabled: boolean, now: Date): Promise<boolean> {
  const rows = await db.update(users).set({ disabledAt: disabled ? now : null })
    .where(eq(users.id, id)).returning({ id: users.id })
  return rows.length > 0
}
