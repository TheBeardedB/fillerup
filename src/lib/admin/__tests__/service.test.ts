import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { Pool } from 'pg'
import * as schema from '@/db/schema'
import { hashToken } from '@/lib/identity/tokens'
import { createInvite, listInvites, revokeInvite, listUsers, setUserDisabled } from '../service'

process.env.NEXTAUTH_SECRET = 'test-secret'
const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('admin service', () => {
  let pool: Pool
  let db: any
  const now = new Date('2026-12-01T12:00:00Z')

  beforeAll(async () => {
    pool = new Pool({ connectionString: url })
    db = drizzle(pool, { schema })
    await migrate(db, { migrationsFolder: './drizzle' })
  })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE accounts, invites, fillups, maintenance, vehicles, users RESTART IDENTITY CASCADE`)
    await db.insert(schema.users).values({ name: 'Admin', isAdmin: true })
  })

  it('createInvite stores only the hash and returns the raw token once', async () => {
    const { id, token } = await createInvite(db, { createdBy: 1, note: 'Mom', expiresInDays: 7, userId: null }, now)
    const [row] = await db.select().from(schema.invites)
    expect(row.id).toBe(id)
    expect(row.tokenHash).toBe(hashToken(token))
    expect(row.expiresAt).toEqual(new Date('2026-12-08T12:00:00Z'))
    expect(row.note).toBe('Mom')
  })

  it('createInvite for a claim refuses an unknown user', async () => {
    await expect(createInvite(db, { createdBy: 1, note: null, expiresInDays: 7, userId: 99 }, now))
      .rejects.toThrow(/no user/i)
  })

  it('listInvites reports status and who used it, never the hash', async () => {
    const { id } = await createInvite(db, { createdBy: 1, note: 'a', expiresInDays: 7, userId: null }, now)
    const [{ id: usedId }] = await db.insert(schema.users).values({ name: 'Friend' }).returning()
    await db.update(schema.invites).set({ usedAt: now, usedBy: usedId }).where(sql`id = ${id}`)
    const rows = await listInvites(db, now)
    expect(rows).toEqual([expect.objectContaining({ note: 'a', status: 'used', usedByName: 'Friend' })])
    expect(JSON.stringify(rows)).not.toMatch(/tokenHash|token_hash/)
  })

  it('revokeInvite revokes a pending invite but not a used one', async () => {
    const a = await createInvite(db, { createdBy: 1, note: null, expiresInDays: 7, userId: null }, now)
    const b = await createInvite(db, { createdBy: 1, note: null, expiresInDays: 7, userId: null }, now)
    await db.update(schema.invites).set({ usedAt: now }).where(sql`id = ${b.id}`)
    expect(await revokeInvite(db, a.id, now)).toBe(true)
    expect(await revokeInvite(db, b.id, now)).toBe(false)
    const rows = await listInvites(db, now)
    expect(rows.find((r: any) => r.id === a.id)!.status).toBe('revoked')
    expect(rows.find((r: any) => r.id === b.id)!.status).toBe('used')
  })

  it('listUsers includes providers, vehicle count and last sign-in', async () => {
    await db.insert(schema.accounts).values([
      { userId: 1, provider: 'github', providerAccountId: '1', lastUsedAt: new Date('2026-11-30T00:00:00Z') },
      { userId: 1, provider: 'google', providerAccountId: 'g', lastUsedAt: new Date('2026-11-29T00:00:00Z') },
    ])
    const [g] = await db.insert(schema.garages).values({ ownerId: 1 }).returning()
    await db.insert(schema.vehicles).values([{ userId: 1, garageId: g.id, name: 'A' }, { userId: 1, garageId: g.id, name: 'B' }])
    const [u] = await listUsers(db)
    expect(u).toEqual(expect.objectContaining({
      id: 1, name: 'Admin', isAdmin: true, vehicleCount: 2,
      providers: ['github', 'google'], lastSignInAt: new Date('2026-11-30T00:00:00Z'),
    }))
  })

  it('listUsers counts cars in the user own garage, whoever added them', async () => {
    const [g] = await db.insert(schema.garages).values({ ownerId: 1 }).returning()
    const [dan] = await db.insert(schema.users).values({ name: 'Dan' }).returning()
    await db.insert(schema.garages).values({ ownerId: dan.id })
    await db.insert(schema.vehicles).values({ userId: dan.id, garageId: g.id, name: 'Added by Dan' })
    const rows = await listUsers(db)
    expect(rows.find((u: any) => u.id === 1)!.vehicleCount).toBe(1)
    expect(rows.find((u: any) => u.id === dan.id)!.vehicleCount).toBe(0)
  })

  it('setUserDisabled toggles disabled_at and keeps data', async () => {
    const [{ id }] = await db.insert(schema.users).values({ name: 'X' }).returning()
    const [g] = await db.insert(schema.garages).values({ ownerId: id }).returning()
    await db.insert(schema.vehicles).values({ userId: id, garageId: g.id, name: 'V' })
    expect(await setUserDisabled(db, id, true, now)).toBe(true)
    expect((await listUsers(db)).find((u: any) => u.id === id)!.disabledAt).toEqual(now)
    expect(await setUserDisabled(db, id, false, now)).toBe(true)
    expect((await listUsers(db)).find((u: any) => u.id === id)).toEqual(expect.objectContaining({ disabledAt: null, vehicleCount: 1 }))
    expect(await setUserDisabled(db, 999, true, now)).toBe(false)
  })
})
