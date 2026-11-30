import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import { sql } from 'drizzle-orm'
import * as schema from '@/db/schema'
import { createIdentityRepo } from '../repo'

// Needs a throwaway Postgres: TEST_DATABASE_URL=postgres://... npm test
const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('drizzle identity repo', () => {
  let pool: Pool
  let db: ReturnType<typeof drizzle<typeof schema>>
  const now = new Date('2026-12-01T12:00:00Z')
  const future = new Date('2026-12-08T12:00:00Z')

  beforeAll(async () => {
    pool = new Pool({ connectionString: url })
    db = drizzle(pool, { schema })
    await migrate(db, { migrationsFolder: './drizzle' })
  })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE accounts, invites, fillups, maintenance, vehicles, users RESTART IDENTITY CASCADE`)
  })

  it('redeem is single-use under race', async () => {
    const repo = createIdentityRepo(db as any)
    await db.insert(schema.invites).values({ tokenHash: 'a'.repeat(64), expiresAt: future })
    const results = await Promise.all([
      repo.redeemInvite('a'.repeat(64), { provider: 'google', providerAccountId: 'g-1', email: null, name: 'One' }, now),
      repo.redeemInvite('a'.repeat(64), { provider: 'google', providerAccountId: 'g-2', email: null, name: 'Two' }, now),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await db.select().from(schema.users)).toHaveLength(1)
    expect(await db.select().from(schema.accounts)).toHaveLength(1)
  })

  it('claim invite attaches to existing user and keeps vehicles', async () => {
    const repo = createIdentityRepo(db as any)
    const [owner] = await db.insert(schema.users).values({ email: 'o@example.com', name: 'O' }).returning()
    await db.insert(schema.vehicles).values({ userId: owner.id, name: 'Truck' })
    await db.insert(schema.invites).values({ tokenHash: 'b'.repeat(64), userId: owner.id, expiresAt: future })
    const r = await repo.redeemInvite('b'.repeat(64), { provider: 'github', providerAccountId: '123', email: null, name: null }, now)
    expect(r).toEqual({ userId: owner.id, claim: true })
    expect(await db.select().from(schema.users)).toHaveLength(1)
    expect(await repo.findAccount('github', '123')).toEqual({ userId: owner.id })
    expect(await repo.peekInvite('b'.repeat(64), now)).toBeNull()
  })

  it('expired invite is not redeemable', async () => {
    const repo = createIdentityRepo(db as any)
    await db.insert(schema.invites).values({ tokenHash: 'c'.repeat(64), expiresAt: new Date('2026-11-01') })
    expect(await repo.peekInvite('c'.repeat(64), now)).toBeNull()
    expect(await repo.redeemInvite('c'.repeat(64), { provider: 'google', providerAccountId: 'g', email: null, name: null }, now)).toBeNull()
  })
})
