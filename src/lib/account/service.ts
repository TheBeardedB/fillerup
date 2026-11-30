import { and, asc, count, eq } from 'drizzle-orm'
import type { db as defaultDb } from '@/db'
import { accounts, users } from '@/db/schema'

type Db = typeof defaultDb

export type LinkedAccount = {
  id: number; provider: string; email: string | null; image: string | null
  createdAt: Date; lastUsedAt: Date | null
}

export async function listAccounts(db: Db, userId: number): Promise<{ accounts: LinkedAccount[]; avatarAccountId: number | null }> {
  const rows = await db.select({
    id: accounts.id, provider: accounts.provider, email: accounts.email, image: accounts.image,
    createdAt: accounts.createdAt, lastUsedAt: accounts.lastUsedAt,
  }).from(accounts).where(eq(accounts.userId, userId)).orderBy(asc(accounts.createdAt), asc(accounts.id))
  const [u] = await db.select({ avatarAccountId: users.avatarAccountId }).from(users).where(eq(users.id, userId))
  return { accounts: rows, avatarAccountId: u?.avatarAccountId ?? null }
}

/** Removes one of the user's sign-ins. Never the last one, so the user can always sign in. */
export async function unlinkAccount(db: Db, userId: number, accountId: number): Promise<'ok' | 'last' | 'not_found'> {
  return db.transaction(async (tx) => {
    // Lock the user row so two concurrent unlinks can't both pass the "not last" check.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
    const [{ n }] = await tx.select({ n: count() }).from(accounts).where(eq(accounts.userId, userId))
    const [target] = await tx.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    if (!target) return 'not_found'
    if (n <= 1) return 'last'
    await tx.delete(accounts).where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    return 'ok'
  })
}

/** Chooses which linked account's photo to show. null = automatic (most recently used). */
export async function setAvatar(db: Db, userId: number, accountId: number | null): Promise<'ok' | 'not_found' | 'no_image'> {
  if (accountId != null) {
    const [a] = await db.select({ image: accounts.image }).from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    if (!a) return 'not_found'
    if (!a.image) return 'no_image'
  }
  await db.update(users).set({ avatarAccountId: accountId }).where(eq(users.id, userId))
  return 'ok'
}

