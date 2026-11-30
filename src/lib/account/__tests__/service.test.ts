import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { Pool } from 'pg'
import * as schema from '@/db/schema'
import { listAccounts, setAvatar, unlinkAccount } from '../service'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('account service', () => {
  let pool: Pool
  let db: any
  let me: number, other: number, gh: number, goo: number, theirs: number

  beforeAll(async () => {
    pool = new Pool({ connectionString: url })
    db = drizzle(pool, { schema })
    await migrate(db, { migrationsFolder: './drizzle' })
  })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE accounts, invites, fillups, maintenance, vehicles, users RESTART IDENTITY CASCADE`)
    ;[{ id: me }, { id: other }] = await db.insert(schema.users).values([{ name: 'Me' }, { name: 'Other' }]).returning()
    ;[{ id: gh }, { id: goo }, { id: theirs }] = await db.insert(schema.accounts).values([
      { userId: me, provider: 'github', providerAccountId: '1', image: 'https://gh/me.png' },
      { userId: me, provider: 'google', providerAccountId: '2', image: null },
      { userId: other, provider: 'github', providerAccountId: '3', image: 'https://gh/o.png' },
    ]).returning()
  })

  it('lists only my accounts and my photo choice', async () => {
    await db.update(schema.users).set({ avatarAccountId: gh }).where(sql`id = ${me}`)
    const r = await listAccounts(db, me)
    expect(r.avatarAccountId).toBe(gh)
    expect(r.accounts.map((a: any) => a.provider)).toEqual(['github', 'google'])
  })

  it('unlinks my account but never my last one, nor someone else\'s', async () => {
    expect(await unlinkAccount(db, me, theirs)).toBe('not_found')
    expect(await unlinkAccount(db, me, goo)).toBe('ok')
    expect(await unlinkAccount(db, me, gh)).toBe('last')
    expect((await listAccounts(db, me)).accounts).toHaveLength(1)
    expect((await listAccounts(db, other)).accounts).toHaveLength(1)
  })

  it('concurrent unlinks leave at least one account', async () => {
    const results = await Promise.all([unlinkAccount(db, me, gh), unlinkAccount(db, me, goo)])
    expect(results.sort()).toEqual(['last', 'ok'])
    expect((await listAccounts(db, me)).accounts).toHaveLength(1)
  })

  it('sets the photo only to my own account that has one, or back to automatic', async () => {
    expect(await setAvatar(db, me, theirs)).toBe('not_found')
    expect(await setAvatar(db, me, goo)).toBe('no_image')
    expect(await setAvatar(db, me, gh)).toBe('ok')
    expect((await listAccounts(db, me)).avatarAccountId).toBe(gh)
    expect(await setAvatar(db, me, null)).toBe('ok')
    expect((await listAccounts(db, me)).avatarAccountId).toBeNull()
  })
})
