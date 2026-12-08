import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { Pool } from 'pg'
import * as schema from '@/db/schema'

export type TestDb = ReturnType<typeof drizzle<typeof schema>>
export type Owner = { userId: number; garageId: number }

export async function openTestDb(url: string): Promise<{ pool: Pool; db: TestDb }> {
  const pool = new Pool({ connectionString: url })
  const db = drizzle(pool, { schema })
  await migrate(db, { migrationsFolder: './drizzle' })
  return { pool, db }
}

/** Every table references users, so the cascade empties the whole schema. */
export async function resetDb(db: TestDb) {
  await db.execute(sql`TRUNCATE users RESTART IDENTITY CASCADE`)
}

/** Adds a user who owns a new, empty garage. */
export async function addUser(db: TestDb, name: string, values: Partial<schema.User> = {}): Promise<Owner> {
  const [u] = await db.insert(schema.users).values({ name, ...values }).returning()
  const [g] = await db.insert(schema.garages).values({ ownerId: u.id }).returning()
  return { userId: u.id, garageId: g.id }
}

export async function share(db: TestDb, garageId: number, userId: number, level: schema.GarageAccessLevel, grantedBy?: number) {
  const [g] = await db.select().from(schema.garages).where(sql`id = ${garageId}`)
  await db.insert(schema.garageAccess).values({ garageId, userId, level, grantedBy: grantedBy ?? g.ownerId })
}

export async function addCar(db: TestDb, garageId: number, addedBy: number, name: string): Promise<schema.Vehicle> {
  const [v] = await db.insert(schema.vehicles).values({ garageId, userId: addedBy, name }).returning()
  return v
}

export async function addFillup(db: TestDb, vehicleId: number, createdBy: number | null, odometer = 1000): Promise<schema.Fillup> {
  const [f] = await db.insert(schema.fillups).values({
    vehicleId, createdBy, date: '2026-11-01', odometer: String(odometer), cost: '40', gallons: '10',
  }).returning()
  return f
}
