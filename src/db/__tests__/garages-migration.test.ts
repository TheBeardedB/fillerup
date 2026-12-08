import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { Pool } from 'pg'

const url = process.env.TEST_DATABASE_URL
const LAST_MIGRATION_BEFORE_GARAGES = 12

// Builds a copy of ./drizzle whose journal stops at the given migration, so a test can
// load data into the pre-garages schema and then apply the garages migration on top.
function migrationsUpTo(idx: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'fillerup-migrations-'))
  cpSync('./drizzle', dir, { recursive: true })
  const journalPath = join(dir, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  journal.entries = journal.entries.filter((e: { idx: number }) => e.idx <= idx)
  writeFileSync(journalPath, JSON.stringify(journal))
  return dir
}

describe.skipIf(!url)('garages migration', () => {
  let pool: Pool
  let db: any
  let oldMigrations: string

  beforeAll(() => {
    // This suite drops the whole schema, so refuse any database not named as a test database.
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('TEST_DATABASE_URL must name a test database')
    pool = new Pool({ connectionString: url })
    db = drizzle(pool)
    oldMigrations = migrationsUpTo(LAST_MIGRATION_BEFORE_GARAGES)
  })
  afterAll(async () => {
    // Leave the shared test database fully migrated for the other suites.
    await resetDatabase()
    await migrate(db, { migrationsFolder: './drizzle' })
    await pool.end()
    rmSync(oldMigrations, { recursive: true, force: true })
  })
  beforeEach(async () => {
    await resetDatabase()
    await migrate(db, { migrationsFolder: oldMigrations })
  })

  async function resetDatabase() {
    await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`)
    await db.execute(sql`DROP SCHEMA public CASCADE`)
    await db.execute(sql`CREATE SCHEMA public`)
  }

  it('puts each car in its owner garage and keeps the active car', async () => {
    await db.execute(sql`INSERT INTO users (name) VALUES ('Ann'), ('Bob')`)
    await db.execute(sql`INSERT INTO vehicles (user_id, name, is_active) VALUES
      (1, 'Truck', true), (1, 'Van', false), (2, 'Bike', false)`)

    await migrate(db, { migrationsFolder: './drizzle' })

    const garages = await db.execute(sql`SELECT id, created_by FROM garages ORDER BY created_by`)
    expect(garages.rows.map((g: any) => g.created_by)).toEqual([1, 2])
    const members = await db.execute(sql`
      SELECT m.user_id, g.created_by FROM garage_members m JOIN garages g ON g.id = m.garage_id ORDER BY m.user_id`)
    expect(members.rows).toEqual([{ user_id: 1, created_by: 1 }, { user_id: 2, created_by: 2 }])
    const cars = await db.execute(sql`
      SELECT v.name, g.created_by FROM vehicles v JOIN garages g ON g.id = v.garage_id ORDER BY v.id`)
    expect(cars.rows).toEqual([
      { name: 'Truck', created_by: 1 }, { name: 'Van', created_by: 1 }, { name: 'Bike', created_by: 2 },
    ])
    const users = await db.execute(sql`SELECT id, active_vehicle_id FROM users ORDER BY id`)
    expect(users.rows).toEqual([{ id: 1, active_vehicle_id: 1 }, { id: 2, active_vehicle_id: null }])
    const isActive = await db.execute(sql`
      SELECT 1 FROM information_schema.columns WHERE table_name = 'vehicles' AND column_name = 'is_active'`)
    expect(isActive.rows).toHaveLength(0)
    const required = await db.execute(sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'vehicles' AND column_name IN ('user_id', 'garage_id') AND is_nullable = 'NO' ORDER BY column_name`)
    expect(required.rows.map((r: any) => r.column_name)).toEqual(['garage_id', 'user_id'])
  })

  it('stops when a car has no owner', async () => {
    await db.execute(sql`INSERT INTO users (name) VALUES ('Ann')`)
    await db.execute(sql`INSERT INTO vehicles (user_id, name) VALUES (1, 'Truck'), (NULL, 'Orphan')`)

    await expect(migrate(db, { migrationsFolder: './drizzle' })).rejects.toThrow(/vehicles without user_id/)
  })
})
