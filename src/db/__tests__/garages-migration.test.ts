import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { Pool } from 'pg'

const url = process.env.TEST_DATABASE_URL
const BEFORE_GARAGES = 12
const GARAGES = 13

// Builds a copy of ./drizzle whose journal stops at the given migration, so a test can
// load data into an older schema and then apply the next migration on top.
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
  let upTo: Record<number, string>

  beforeAll(() => {
    // This suite drops the whole schema, so refuse any database not named as a test database.
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('TEST_DATABASE_URL must name a test database')
    pool = new Pool({ connectionString: url })
    db = drizzle(pool)
    upTo = { [BEFORE_GARAGES]: migrationsUpTo(BEFORE_GARAGES), [GARAGES]: migrationsUpTo(GARAGES) }
  })
  afterAll(async () => {
    // Leave the shared test database fully migrated for the other suites.
    await resetDatabase()
    await migrate(db, { migrationsFolder: './drizzle' })
    await pool.end()
    for (const dir of Object.values(upTo)) rmSync(dir, { recursive: true, force: true })
  })
  beforeEach(async () => { await resetDatabase() })

  async function loadAt(idx: number) {
    await migrate(db, { migrationsFolder: upTo[idx] })
  }

  async function resetDatabase() {
    await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`)
    await db.execute(sql`DROP SCHEMA public CASCADE`)
    await db.execute(sql`CREATE SCHEMA public`)
  }

  it('0013 puts each car in its owner garage and keeps the active car', async () => {
    await loadAt(BEFORE_GARAGES)
    await db.execute(sql`INSERT INTO users (name) VALUES ('Ann'), ('Bob')`)
    await db.execute(sql`INSERT INTO vehicles (user_id, name, is_active) VALUES
      (1, 'Truck', true), (1, 'Van', false), (2, 'Bike', false)`)

    await loadAt(GARAGES)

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

  it('0013 stops when a car has no owner', async () => {
    await loadAt(BEFORE_GARAGES)
    await db.execute(sql`INSERT INTO users (name) VALUES ('Ann')`)
    await db.execute(sql`INSERT INTO vehicles (user_id, name) VALUES (1, 'Truck'), (NULL, 'Orphan')`)

    await expect(loadAt(GARAGES)).rejects.toThrow(/vehicles without user_id/)
  })

  it('0014 migrates PR 1 garages to owned garages', async () => {
    await loadAt(GARAGES)
    await db.execute(sql`INSERT INTO users (name) VALUES ('Ann'), ('Bob')`)
    await db.execute(sql`INSERT INTO garages (created_by) VALUES (1), (2)`)
    await db.execute(sql`INSERT INTO garage_members (user_id, garage_id) VALUES (1, 1), (2, 2)`)
    await db.execute(sql`INSERT INTO vehicles (user_id, garage_id, name) VALUES (1, 1, 'Van')`)

    await migrate(db, { migrationsFolder: './drizzle' })

    const garages = await db.execute(sql`SELECT id, owner_id FROM garages ORDER BY id`)
    expect(garages.rows).toEqual([{ id: 1, owner_id: 1 }, { id: 2, owner_id: 2 }])
    const tables = await db.execute(sql`
      SELECT table_name FROM information_schema.tables WHERE table_name IN ('garage_members', 'garage_access')`)
    expect(tables.rows.map((r: any) => r.table_name)).toEqual(['garage_access'])
    expect((await db.execute(sql`SELECT * FROM garage_access`)).rows).toEqual([])
    expect((await db.execute(sql`SELECT garage_id FROM vehicles`)).rows).toEqual([{ garage_id: 1 }])
    await expect(db.execute(sql`INSERT INTO garages (owner_id) VALUES (1)`)).rejects.toThrow(/unique|duplicate/i)
  })

  it('0014 stops when a member is not the garage creator', async () => {
    await loadAt(GARAGES)
    await db.execute(sql`INSERT INTO users (name) VALUES ('Ann'), ('Bob')`)
    await db.execute(sql`INSERT INTO garages (created_by) VALUES (1)`)
    await db.execute(sql`INSERT INTO garage_members (user_id, garage_id) VALUES (1, 1), (2, 1)`)

    await expect(migrate(db, { migrationsFolder: './drizzle' })).rejects.toThrow(/garage_members that are not owners/)
  })
})
