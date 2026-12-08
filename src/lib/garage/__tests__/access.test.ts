import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import type { Pool } from 'pg'
import * as schema from '@/db/schema'
import {
  can, canDeleteVehicle, canEditEntry, garageLevel, getActiveVehicleId, getOwnGarageId, listReachableVehicles,
  setActiveVehicle, userLabel, vehicleAccess, type AccessLevel, type Action,
} from '../access'
import { addCar, addUser, openTestDb, resetDb, share, type TestDb } from './fixtures'

const url = process.env.TEST_DATABASE_URL

describe('can and canEditEntry', () => {
  it('can follows the spec table', () => {
    const allowed: Record<Action, AccessLevel[]> = {
      view: ['view', 'log', 'manage', 'own'],
      revealPlate: ['log', 'manage', 'own'],
      log: ['log', 'manage', 'own'],
      editAnyEntry: ['manage', 'own'],
      manageCars: ['manage', 'own'],
      manageAccess: ['manage', 'own'],
    }
    for (const [action, levels] of Object.entries(allowed) as [Action, AccessLevel[]][]) {
      for (const level of ['view', 'log', 'manage', 'own'] as AccessLevel[]) {
        expect([action, level, can(level, action)]).toEqual([action, level, levels.includes(level)])
      }
    }
  })

  it("canEditEntry: log only own, null adder is nobody's", () => {
    expect(canEditEntry('log', 7, 7)).toBe(true)
    expect(canEditEntry('log', 7, 8)).toBe(false)
    expect(canEditEntry('log', 7, null)).toBe(false)
    expect(canEditEntry('view', 7, 7)).toBe(false)
    expect(canEditEntry('manage', 7, null)).toBe(true)
    expect(canEditEntry('own', 7, 8)).toBe(true)
  })
})

describe.skipIf(!url)('garage access levels', () => {
  let pool: Pool
  let db: TestDb

  beforeAll(async () => { ({ pool, db } = await openTestDb(url!)) })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => { await resetDb(db) })

  it('getOwnGarageId returns the owned garage', async () => {
    const ann = await addUser(db, 'Ann')
    expect(await getOwnGarageId(db, ann.userId)).toBe(ann.garageId)
  })

  it('garageLevel returns own, each shared level, and null', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    const cat = await addUser(db, 'Cat')
    const eve = await addUser(db, 'Eve')
    await share(db, ann.garageId, bob.userId, 'log')
    await share(db, ann.garageId, cat.userId, 'manage')
    expect(await garageLevel(db, ann.userId, ann.garageId)).toBe('own')
    expect(await garageLevel(db, bob.userId, ann.garageId)).toBe('log')
    expect(await garageLevel(db, cat.userId, ann.garageId)).toBe('manage')
    expect(await garageLevel(db, eve.userId, ann.garageId)).toBeNull()
  })

  it('listReachableVehicles lists own then shared with level and owner label', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    const zed = await addUser(db, '', { email: 'zed@example.com' })
    const eve = await addUser(db, 'Eve')
    await addCar(db, bob.garageId, bob.userId, 'Van')
    await addCar(db, zed.garageId, zed.userId, 'Bike')
    await addCar(db, ann.garageId, ann.userId, 'Truck')
    await addCar(db, eve.garageId, eve.userId, 'Hidden')
    await share(db, bob.garageId, ann.userId, 'view')
    await share(db, zed.garageId, ann.userId, 'log')
    const cars = await listReachableVehicles(db, ann.userId)
    expect(cars.map(c => [c.name, c.level, c.ownerLabel])).toEqual([
      ['Truck', 'own', 'Ann'], ['Bike', 'log', 'z•••@example.com'], ['Van', 'view', 'Bob'],
    ])
  })

  it('vehicleAccess is null for an unshared garage', async () => {
    const ann = await addUser(db, 'Ann')
    const eve = await addUser(db, 'Eve')
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    expect(await vehicleAccess(db, eve.userId, van.id)).toBeNull()
    await share(db, ann.garageId, eve.userId, 'view')
    expect(await vehicleAccess(db, eve.userId, van.id)).toEqual({ vehicle: expect.objectContaining({ id: van.id }), level: 'view' })
    expect(await vehicleAccess(db, eve.userId, 999)).toBeNull()
  })

  it('canDeleteVehicle: manage and own only, never the last car', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    const cat = await addUser(db, 'Cat')
    await share(db, ann.garageId, bob.userId, 'log')
    await share(db, ann.garageId, cat.userId, 'manage')
    const van = await addCar(db, ann.garageId, bob.userId, 'Van')
    expect(await canDeleteVehicle(db, ann.userId, van)).toBe('last_vehicle')
    await addCar(db, ann.garageId, ann.userId, 'Bike')
    expect(await canDeleteVehicle(db, bob.userId, van)).toBe('not_allowed')
    expect(await canDeleteVehicle(db, cat.userId, van)).toBe('ok')
    expect(await canDeleteVehicle(db, ann.userId, van)).toBe('ok')
  })

  it('getActiveVehicleId falls back when access is lost', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    await addCar(db, bob.garageId, bob.userId, 'Zephyr')
    const scooter = await addCar(db, bob.garageId, bob.userId, 'Scooter')
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await share(db, ann.garageId, bob.userId, 'log')
    expect(await setActiveVehicle(db, bob.userId, van.id)).toBe(true)
    expect(await getActiveVehicleId(db, bob.userId)).toBe(van.id)

    await db.delete(schema.garageAccess).where(eq(schema.garageAccess.userId, bob.userId))
    expect(await getActiveVehicleId(db, bob.userId)).toBe(scooter.id)
  })

  it('getActiveVehicleId ignores a view-only car', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await share(db, ann.garageId, bob.userId, 'view')
    await db.update(schema.users).set({ activeVehicleId: van.id }).where(eq(schema.users.id, bob.userId))
    expect(await getActiveVehicleId(db, bob.userId)).toBeNull()
  })

  it('setActiveVehicle refuses view and unshared cars', async () => {
    const ann = await addUser(db, 'Ann')
    const bob = await addUser(db, 'Bob')
    const eve = await addUser(db, 'Eve')
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await share(db, ann.garageId, bob.userId, 'view')
    expect(await setActiveVehicle(db, bob.userId, van.id)).toBe(false)
    expect(await setActiveVehicle(db, eve.userId, van.id)).toBe(false)
  })

  it('userLabel masks an email when the name is empty', async () => {
    await addUser(db, '', { email: 'nina@example.com' })
    await addUser(db, 'Ann', { email: 'ann@example.com' })
    const rows = await db.select({ label: userLabel }).from(schema.users).orderBy(schema.users.id)
    expect(rows.map(r => r.label)).toEqual(['n•••@example.com', 'Ann'])
  })
})
