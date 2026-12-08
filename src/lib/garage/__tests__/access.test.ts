import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { eq, sql } from 'drizzle-orm'
import { Pool } from 'pg'
import * as schema from '@/db/schema'
import {
  canDeleteVehicle, findAccessibleVehicle, getActiveVehicleId, getGarageId, listGarageVehicles, setActiveVehicle,
} from '../access'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('garage access', () => {
  let pool: Pool
  let db: any

  beforeAll(async () => {
    pool = new Pool({ connectionString: url })
    db = drizzle(pool, { schema })
    await migrate(db, { migrationsFolder: './drizzle' })
  })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE accounts, invites, fillups, maintenance, vehicles, garage_members, garages, users RESTART IDENTITY CASCADE`)
  })

  async function addUser(name: string, garageId?: number): Promise<{ userId: number; garageId: number }> {
    const [u] = await db.insert(schema.users).values({ name }).returning()
    if (garageId === undefined) {
      const [g] = await db.insert(schema.garages).values({ createdBy: u.id }).returning()
      garageId = g.id as number
    }
    await db.insert(schema.garageMembers).values({ userId: u.id, garageId })
    return { userId: u.id, garageId }
  }

  async function addCar(owner: { userId: number; garageId: number }, name: string): Promise<schema.Vehicle> {
    const [v] = await db.insert(schema.vehicles).values({ userId: owner.userId, garageId: owner.garageId, name }).returning()
    return v
  }

  it('getGarageId returns the member garage and throws for a user without one', async () => {
    const ann = await addUser('Ann')
    expect(await getGarageId(db, ann.userId)).toBe(ann.garageId)
    const [loner] = await db.insert(schema.users).values({ name: 'Loner' }).returning()
    await expect(getGarageId(db, loner.id)).rejects.toThrow(/no garage/i)
  })

  it('listGarageVehicles returns every car in the garage by name and none from another garage', async () => {
    const ann = await addUser('Ann')
    const bob = await addUser('Bob', ann.garageId)
    const eve = await addUser('Eve')
    await addCar(ann, 'Van')
    await addCar(bob, 'Bike')
    await addCar(eve, 'Truck')
    expect((await listGarageVehicles(db, bob.userId)).map((v) => v.name)).toEqual(['Bike', 'Van'])
  })

  it('findAccessibleVehicle returns a car in the same garage and null for another garage', async () => {
    const ann = await addUser('Ann')
    const bob = await addUser('Bob', ann.garageId)
    const eve = await addUser('Eve')
    const van = await addCar(ann, 'Van')
    const truck = await addCar(eve, 'Truck')
    expect((await findAccessibleVehicle(db, bob.userId, van.id))?.id).toBe(van.id)
    expect(await findAccessibleVehicle(db, bob.userId, truck.id)).toBeNull()
    expect(await findAccessibleVehicle(db, bob.userId, 999)).toBeNull()
  })

  it('canDeleteVehicle allows owner and creator, refuses other members', async () => {
    const ann = await addUser('Ann')
    const bob = await addUser('Bob', ann.garageId)
    const cat = await addUser('Cat', ann.garageId)
    await addCar(ann, 'Van')
    const bike = await addCar(bob, 'Bike')
    expect(await canDeleteVehicle(db, bob.userId, bike)).toBe('ok')
    expect(await canDeleteVehicle(db, ann.userId, bike)).toBe('ok')
    expect(await canDeleteVehicle(db, cat.userId, bike)).toBe('not_allowed')
  })

  it('canDeleteVehicle refuses the last car in the garage', async () => {
    const ann = await addUser('Ann')
    await addUser('Bob', ann.garageId)
    const van = await addCar(ann, 'Van')
    expect(await canDeleteVehicle(db, ann.userId, van)).toBe('last_vehicle')
  })

  it('canDeleteVehicle counts every car in the garage, whoever owns it', async () => {
    const ann = await addUser('Ann')
    const bob = await addUser('Bob', ann.garageId)
    const van = await addCar(ann, 'Van')
    await addCar(bob, 'Bike')
    expect(await canDeleteVehicle(db, ann.userId, van)).toBe('ok')
  })

  it('getActiveVehicleId ignores a car outside the garage', async () => {
    const ann = await addUser('Ann')
    const eve = await addUser('Eve')
    await addCar(ann, 'Van')
    const bike = await addCar(ann, 'Bike')
    const truck = await addCar(eve, 'Truck')
    await db.update(schema.users).set({ activeVehicleId: truck.id }).where(eq(schema.users.id, ann.userId))
    expect(await getActiveVehicleId(db, ann.userId)).toBe(bike.id)
  })

  it('getActiveVehicleId returns null for an empty garage', async () => {
    const ann = await addUser('Ann')
    expect(await getActiveVehicleId(db, ann.userId)).toBeNull()
  })

  it('setActiveVehicle stores an accessible car and refuses a car outside the garage', async () => {
    const ann = await addUser('Ann')
    const bob = await addUser('Bob', ann.garageId)
    const eve = await addUser('Eve')
    await addCar(ann, 'Bike')
    const van = await addCar(ann, 'Van')
    const truck = await addCar(eve, 'Truck')
    expect(await setActiveVehicle(db, bob.userId, van.id)).toBe(true)
    expect(await getActiveVehicleId(db, bob.userId)).toBe(van.id)
    expect(await setActiveVehicle(db, bob.userId, truck.id)).toBe(false)
    expect(await getActiveVehicleId(db, bob.userId)).toBe(van.id)
  })
})
