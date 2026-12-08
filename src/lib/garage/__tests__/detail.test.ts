import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { Pool } from 'pg'
import * as schema from '@/db/schema'
import { garageIsShared, listVehicleFillups, listVehicleService } from '../detail'
import { addCar, addFillup, addUser, openTestDb, resetDb, share, type TestDb } from './fixtures'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('vehicle detail data', () => {
  let pool: Pool
  let db: TestDb

  beforeAll(async () => { ({ pool, db } = await openTestDb(url!)) })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => { await resetDb(db) })

  it('entry adder labels are masked', async () => {
    const ann = await addUser(db, 'Ann')
    const nina = await addUser(db, '', { email: 'nina@example.com' })
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await addFillup(db, van.id, nina.userId, 1000)
    await addFillup(db, van.id, null, 2000)
    await db.insert(schema.maintenance).values({ vehicleId: van.id, type: 'oil_change', date: '2026-11-01', createdBy: ann.userId })
    expect((await listVehicleFillups(db, van.id)).map(f => f.addedBy)).toEqual(['n•••@example.com', null])
    expect((await listVehicleService(db, van.id)).map(r => r.addedBy)).toEqual(['Ann'])
  })

  it('garageIsShared is true once anyone has access', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    expect(await garageIsShared(db, ann.garageId)).toBe(false)
    await share(db, ann.garageId, bob.userId, 'view')
    expect(await garageIsShared(db, ann.garageId)).toBe(true)
  })
})
