import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import { db as defaultDb } from '@/db'
import { accounts, invites, users } from '@/db/schema'
import type { IdentityRepo } from './types'

type Db = typeof defaultDb

export function createIdentityRepo(db: Db): IdentityRepo {
  return {
    async findAccount(provider, providerAccountId) {
      const [a] = await db.select({ userId: accounts.userId }).from(accounts)
        .where(and(eq(accounts.provider, provider), eq(accounts.providerAccountId, providerAccountId)))
        .limit(1)
      return a ?? null
    },

    async getUser(id) {
      const [u] = await db.select({
        id: users.id, isAdmin: users.isAdmin, disabledAt: users.disabledAt,
        // Chosen account's photo if it still has one, else the most recently used account's.
        image: sql<string | null>`coalesce(
          (SELECT a.image FROM accounts a WHERE a.id = "users"."avatar_account_id" AND a.user_id = "users"."id"),
          (SELECT a.image FROM accounts a WHERE a.user_id = "users"."id" AND a.image IS NOT NULL
             ORDER BY a.last_used_at DESC NULLS LAST, a.id DESC LIMIT 1)
        )`,
      }).from(users).where(eq(users.id, id)).limit(1)
      return u ?? null
    },

    async touchAccount(provider, providerAccountId, now, image) {
      await db.update(accounts).set(image ? { lastUsedAt: now, image } : { lastUsedAt: now })
        .where(and(eq(accounts.provider, provider), eq(accounts.providerAccountId, providerAccountId)))
    },

    async addAccount(a) {
      await db.insert(accounts).values({ ...a, lastUsedAt: new Date() })
    },

    async peekInvite(tokenHash, now) {
      const [i] = await db.select({ userId: invites.userId }).from(invites)
        .where(and(
          eq(invites.tokenHash, tokenHash),
          isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, now),
        ))
        .limit(1)
      return i ?? null
    },

    async redeemInvite(tokenHash, account, now) {
      return db.transaction(async (tx) => {
        // Conditional update claims the invite; a concurrent redeem sees zero rows.
        const [claimed] = await tx.update(invites).set({ usedAt: now })
          .where(and(
            eq(invites.tokenHash, tokenHash),
            isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, now),
          ))
          .returning({ id: invites.id, userId: invites.userId })
        if (!claimed) return null

        let userId = claimed.userId
        if (userId == null) {
          const [created] = await tx.insert(users)
            .values({ email: account.email, name: account.name })
            .returning({ id: users.id })
          userId = created.id
        }
        await tx.update(invites).set({ usedBy: userId }).where(eq(invites.id, claimed.id))
        await tx.insert(accounts).values({
          userId, provider: account.provider, providerAccountId: account.providerAccountId,
          email: account.email, image: account.image ?? null, lastUsedAt: now,
        })
        return { userId, claim: claimed.userId != null }
      })
    },
  }
}

export const drizzleIdentityRepo: IdentityRepo = createIdentityRepo(defaultDb)
