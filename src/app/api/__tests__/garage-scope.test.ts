import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { Pool } from 'pg'
import * as schema from '@/db/schema'

const { getCurrentUser, holder } = vi.hoisted(() => ({ getCurrentUser: vi.fn(), holder: { db: null as any } }))
vi.mock('@/lib/current-user', () => ({ getCurrentUser: () => getCurrentUser() }))
vi.mock('@/db', () => ({ get db() { return holder.db } }))

import * as vehiclesRoute from '../vehicles/route'
import * as vehicleRoute from '../vehicles/[id]/route'
import * as fillupsRoute from '../fillups/route'
import * as maintenanceIdRoute from '../maintenance/[id]/route'

const url = process.env.TEST_DATABASE_URL
const req = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost/x', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const signIn = (id: number) => getCurrentUser.mockResolvedValue({ id, isAdmin: false, disabledAt: null })

describe.skipIf(!url)('routes scope cars to the garage', () => {
  let pool: Pool
  let ann: number, bob: number, eve: number
  let van: number, bike: number, truck: number

  beforeAll(async () => {
    pool = new Pool({ connectionString: url })
    holder.db = drizzle(pool, { schema })
    await migrate(holder.db, { migrationsFolder: './drizzle' })
  })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    const db = holder.db
    await db.execute(sql`TRUNCATE accounts, invites, fillups, maintenance, vehicles, garage_members, garages, users RESTART IDENTITY CASCADE`)
    const users = await db.insert(schema.users).values([{ name: 'Ann' }, { name: 'Bob' }, { name: 'Eve' }]).returning()
    ;[ann, bob, eve] = users.map((u: schema.User) => u.id)
    const [shared, other] = await db.insert(schema.garages).values([{ createdBy: ann }, { createdBy: eve }]).returning()
    await db.insert(schema.garageMembers).values([
      { userId: ann, garageId: shared.id }, { userId: bob, garageId: shared.id }, { userId: eve, garageId: other.id },
    ])
    const cars = await db.insert(schema.vehicles).values([
      { userId: ann, garageId: shared.id, name: 'Van' },
      { userId: bob, garageId: shared.id, name: 'Bike' },
      { userId: eve, garageId: other.id, name: 'Truck' },
    ]).returning()
    ;[van, bike, truck] = cars.map((v: schema.Vehicle) => v.id)
  })

  it('lists every car in the garage with the member own active car', async () => {
    signIn(bob)
    await vehicleRoute.PATCH(req({ isActive: true }, 'PATCH'), { params: { id: String(van) } })
    const list = await (await vehiclesRoute.GET()).json()
    expect(list.map((v: any) => [v.name, v.isActive])).toEqual([['Bike', false], ['Van', true]])

    signIn(ann)
    const annList = await (await vehiclesRoute.GET()).json()
    expect(annList.map((v: any) => [v.name, v.isActive])).toEqual([['Bike', true], ['Van', false]])
  })

  it('a member logs a fill-up on another member car, an outsider gets 404', async () => {
    signIn(bob)
    const ok = await fillupsRoute.POST(req({ vehicleId: van, date: '2026-11-01', odometer: 100, cost: 40, gallons: 10 }))
    expect(ok.status).toBe(201)

    signIn(eve)
    const denied = await fillupsRoute.POST(req({ vehicleId: van, date: '2026-11-02', odometer: 200, cost: 40, gallons: 10 }))
    expect(denied.status).toBe(404)
  })

  it('an outsider cannot edit a service record in another garage', async () => {
    const [record] = await holder.db.insert(schema.maintenance)
      .values({ vehicleId: van, type: 'oil_change', date: '2026-11-01' }).returning()
    signIn(eve)
    const res = await maintenanceIdRoute.PATCH(req({ notes: 'x' }, 'PATCH'), { params: { id: String(record.id) } })
    expect(res.status).toBe(404)
  })

  it('delete is for the owner or the creator, and never the last car', async () => {
    signIn(bob)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(van) } })).status).toBe(403)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(truck) } })).status).toBe(404)

    signIn(ann)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(bike) } })).status).toBe(200)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(van) } })).status).toBe(400)
  })

  it('a new car goes into the caller garage with the caller as owner', async () => {
    signIn(bob)
    const res = await vehiclesRoute.POST(req({ name: 'Scooter' }))
    expect(res.status).toBe(201)
    const created = await res.json()
    const [annGarage] = await holder.db.select().from(schema.garageMembers).where(sql`user_id = ${ann}`)
    expect(created).toEqual(expect.objectContaining({ userId: bob, garageId: annGarage.garageId }))
  })
})
