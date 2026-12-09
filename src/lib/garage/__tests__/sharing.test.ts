import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import type { Pool } from 'pg'
import * as schema from '@/db/schema'
import { vehicleAccess } from '../access'
import { changeAccess, grantAccess, leaveGarage, listAccess, listGrantableUsers, removeAccess } from '../sharing'
import { addCar, addUser, openTestDb, resetDb, share, type Owner, type TestDb } from './fixtures'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('garage sharing', () => {
  let pool: Pool
  let db: TestDb
  let ann: Owner, bob: Owner, cat: Owner, dan: Owner, eve: Owner

  beforeAll(async () => { ({ pool, db } = await openTestDb(url!)) })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await resetDb(db)
    ;[ann, bob, cat, dan, eve] = await Promise.all(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map(n => addUser(db, n)))
  })

  const levels = async () => (await listAccess(db, ann.userId, ann.garageId))!.map(a => [a.label, a.level])

  it('owner grants each level', async () => {
    expect(await grantAccess(db, ann.userId, ann.garageId, bob.userId, 'view')).toBe('ok')
    expect(await grantAccess(db, ann.userId, ann.garageId, cat.userId, 'log')).toBe('ok')
    expect(await grantAccess(db, ann.userId, ann.garageId, dan.userId, 'manage')).toBe('ok')
    expect(await levels()).toEqual([['Bob', 'view'], ['Cat', 'log'], ['Dan', 'manage']])
  })

  it('manager grants view and log', async () => {
    await share(db, ann.garageId, dan.userId, 'manage')
    expect(await grantAccess(db, dan.userId, ann.garageId, bob.userId, 'view')).toBe('ok')
    expect(await grantAccess(db, dan.userId, ann.garageId, cat.userId, 'log')).toBe('ok')
    const [bobRow] = (await db.select().from(schema.garageAccess)).filter(r => r.userId === bob.userId)
    expect(bobRow.grantedBy).toBe(dan.userId)
  })

  it('manager cannot grant, change or remove Manage', async () => {
    await share(db, ann.garageId, dan.userId, 'manage')
    await share(db, ann.garageId, cat.userId, 'manage')
    await share(db, ann.garageId, bob.userId, 'log')
    expect(await grantAccess(db, dan.userId, ann.garageId, eve.userId, 'manage')).toBe('owner_only')
    expect(await changeAccess(db, dan.userId, ann.garageId, bob.userId, 'manage')).toBe('owner_only')
    expect(await changeAccess(db, dan.userId, ann.garageId, cat.userId, 'log')).toBe('owner_only')
    expect(await removeAccess(db, dan.userId, ann.garageId, cat.userId)).toBe('owner_only')
    expect(await levels()).toEqual([['Bob', 'log'], ['Cat', 'manage'], ['Dan', 'manage']])
  })

  it('manager changes and removes view and log users', async () => {
    await share(db, ann.garageId, dan.userId, 'manage')
    await share(db, ann.garageId, bob.userId, 'log')
    await share(db, ann.garageId, cat.userId, 'view')
    expect(await changeAccess(db, dan.userId, ann.garageId, bob.userId, 'view')).toBe('ok')
    expect(await removeAccess(db, dan.userId, ann.garageId, cat.userId)).toBe('ok')
    expect(await levels()).toEqual([['Bob', 'view'], ['Dan', 'manage']])
  })

  it('owner promotes, demotes and removes managers', async () => {
    await share(db, ann.garageId, dan.userId, 'log')
    expect(await changeAccess(db, ann.userId, ann.garageId, dan.userId, 'manage')).toBe('ok')
    expect(await levels()).toEqual([['Dan', 'manage']])
    expect(await changeAccess(db, ann.userId, ann.garageId, dan.userId, 'log')).toBe('ok')
    expect(await removeAccess(db, ann.userId, ann.garageId, dan.userId)).toBe('ok')
    expect(await levels()).toEqual([])
  })

  it('view and log users cannot manage access', async () => {
    await share(db, ann.garageId, bob.userId, 'log')
    await share(db, ann.garageId, cat.userId, 'view')
    expect(await listAccess(db, bob.userId, ann.garageId)).toBeNull()
    expect(await grantAccess(db, bob.userId, ann.garageId, eve.userId, 'view')).toBe('not_manager')
    expect(await changeAccess(db, bob.userId, ann.garageId, cat.userId, 'log')).toBe('not_manager')
    expect(await removeAccess(db, cat.userId, ann.garageId, bob.userId)).toBe('not_manager')
    expect(await grantAccess(db, eve.userId, ann.garageId, eve.userId, 'view')).toBe('not_found')
  })

  it('grant refuses owner, existing, disabled and unknown users', async () => {
    await share(db, ann.garageId, bob.userId, 'view')
    const dis = await addUser(db, 'Dis', { disabledAt: new Date() })
    expect(await grantAccess(db, ann.userId, ann.garageId, ann.userId, 'view')).toBe('not_grantable')
    expect(await grantAccess(db, ann.userId, ann.garageId, bob.userId, 'log')).toBe('not_grantable')
    expect(await grantAccess(db, ann.userId, ann.garageId, dis.userId, 'view')).toBe('not_grantable')
    expect(await grantAccess(db, ann.userId, ann.garageId, 999, 'view')).toBe('not_grantable')
    expect(await levels()).toEqual([['Bob', 'view']])
  })

  it('changing or removing an unknown grantee is not_found', async () => {
    expect(await changeAccess(db, ann.userId, ann.garageId, bob.userId, 'log')).toBe('not_found')
    expect(await removeAccess(db, ann.userId, ann.garageId, bob.userId)).toBe('not_found')
  })

  it('listAccess marks disabled users', async () => {
    await share(db, ann.garageId, bob.userId, 'log')
    await db.update(schema.users).set({ disabledAt: new Date() }).where(eq(schema.users.id, bob.userId))
    expect(await listAccess(db, ann.userId, ann.garageId)).toEqual([
      { userId: bob.userId, label: 'Bob', level: 'log', disabled: true },
    ])
  })

  it('listGrantableUsers excludes owner, grantees and disabled users', async () => {
    await share(db, ann.garageId, bob.userId, 'view')
    await db.update(schema.users).set({ disabledAt: new Date() }).where(eq(schema.users.id, cat.userId))
    expect((await listGrantableUsers(db, ann.userId, ann.garageId)).map(u => u.label)).toEqual(['Dan', 'Eve'])
    expect(await listGrantableUsers(db, bob.userId, ann.garageId)).toEqual([])
  })

  it('leaveGarage removes the row; the owner cannot leave', async () => {
    await share(db, ann.garageId, bob.userId, 'log')
    expect(await leaveGarage(db, bob.userId, ann.garageId)).toBe('ok')
    expect(await leaveGarage(db, bob.userId, ann.garageId)).toBe('not_found')
    expect(await leaveGarage(db, ann.userId, ann.garageId)).toBe('not_found')
  })

  it("a removed user loses reach to the garage's cars", async () => {
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await share(db, ann.garageId, bob.userId, 'log')
    expect(await vehicleAccess(db, bob.userId, van.id)).not.toBeNull()
    await removeAccess(db, ann.userId, ann.garageId, bob.userId)
    expect(await vehicleAccess(db, bob.userId, van.id)).toBeNull()
  })
})
