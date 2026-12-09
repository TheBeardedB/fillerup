import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { Pool } from 'pg'
import * as schema from '@/db/schema'
import { setActiveVehicle } from '../access'
import { getGarageOverview } from '../overview'
import { addCar, addUser, openTestDb, resetDb, share, type Owner, type TestDb } from './fixtures'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('garage overview', () => {
  let pool: Pool
  let db: TestDb
  let ann: Owner, bob: Owner, zed: Owner

  beforeAll(async () => { ({ pool, db } = await openTestDb(url!)) })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await resetDb(db)
    ;[ann, bob, zed] = await Promise.all(['Ann', 'Bob', 'Zed'].map(n => addUser(db, n)))
  })

  async function fill(vehicleId: number, odometer: number, gallons: number, milesTravelled: number | null) {
    await db.insert(schema.fillups).values({
      vehicleId, date: '2026-11-01', odometer: String(odometer), cost: '40', gallons: String(gallons),
      milesTravelled: milesTravelled == null ? null : String(milesTravelled),
      milesPerGallon: milesTravelled == null ? null : String(milesTravelled / gallons),
    })
  }

  it('overview lists own garage and shared garages with levels', async () => {
    await addCar(db, ann.garageId, ann.userId, 'Van')
    await addCar(db, bob.garageId, bob.userId, 'Truck')
    await share(db, zed.garageId, ann.userId, 'view')
    await share(db, bob.garageId, ann.userId, 'log')
    await share(db, ann.garageId, zed.userId, 'view')
    const o = await getGarageOverview(db, ann.userId)
    expect(o.own).toEqual({ garageId: ann.garageId, accessCount: 1, cars: [expect.objectContaining({ name: 'Van', level: 'own', fillupCount: 0 })] })
    expect(o.shared.map(s => [s.ownerLabel, s.level, s.cars.map(c => c.name)])).toEqual([
      ['Bob', 'log', ['Truck']], ['Zed', 'view', []],
    ])
  })

  it('a user with no cars gets an empty overview', async () => {
    expect(await getGarageOverview(db, ann.userId)).toEqual({
      active: null, own: { garageId: ann.garageId, accessCount: 0, cars: [] }, shared: [],
    })
  })

  it('active card carries stats', async () => {
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await fill(van.id, 1000, 10, null)
    await fill(van.id, 1300, 10, 300)
    await fill(van.id, 1500, 10, 200)
    await db.insert(schema.maintenance).values([
      { vehicleId: van.id, type: 'oil_change', date: '2026-10-01', odometer: '900' },
      { vehicleId: van.id, type: 'oil_change', date: '2026-11-01', odometer: '1200' },
    ])
    const o = await getGarageOverview(db, ann.userId)
    expect(o.active).toEqual(expect.objectContaining({ id: van.id, level: 'own', fillupCount: 3, avgMpg: 25, milesSinceOilChange: 300 }))
  })

  it('milesSinceOilChange is 0 when the oil change is past the last fill-up', async () => {
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await fill(van.id, 1000, 10, null)
    await db.insert(schema.maintenance).values({ vehicleId: van.id, type: 'oil_change', date: '2026-11-05', odometer: '1100' })
    expect((await getGarageOverview(db, ann.userId)).active).toEqual(expect.objectContaining({ milesSinceOilChange: 0 }))
  })

  it('milesSinceOilChange is null without an oil change', async () => {
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await fill(van.id, 1000, 10, null)
    const o = await getGarageOverview(db, ann.userId)
    expect(o.active).toEqual(expect.objectContaining({ fillupCount: 1, avgMpg: null, milesSinceOilChange: null }))
  })

  it('a view-only shared garage appears but its cars are not the active car', async () => {
    const truck = await addCar(db, bob.garageId, bob.userId, 'Truck')
    await share(db, bob.garageId, ann.userId, 'view')
    expect(await setActiveVehicle(db, ann.userId, truck.id)).toBe(false)
    const o = await getGarageOverview(db, ann.userId)
    expect(o.active).toBeNull()
    expect(o.shared[0].cars.map(c => c.name)).toEqual(['Truck'])
  })

  it('a shared active car shows the shared level', async () => {
    const truck = await addCar(db, bob.garageId, bob.userId, 'Truck')
    await share(db, bob.garageId, ann.userId, 'log')
    await setActiveVehicle(db, ann.userId, truck.id)
    expect((await getGarageOverview(db, ann.userId)).active).toEqual(expect.objectContaining({ id: truck.id, level: 'log' }))
  })
})
