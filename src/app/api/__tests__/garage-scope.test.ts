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
import * as maintenanceRoute from '../maintenance/route'
import * as fillupIdRoute from '../fillups/[id]/route'
import * as importRoute from '../fillups/import/route'
import * as exportRoute from '../vehicles/[id]/export/route'
import * as plateRoute from '../vehicles/[id]/license-plate/route'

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

  it('an outsider cannot edit a car, and a member can', async () => {
    signIn(eve)
    expect((await vehicleRoute.PATCH(req({ name: 'Mine' }, 'PATCH'), { params: { id: String(van) } })).status).toBe(404)
    signIn(bob)
    const res = await vehicleRoute.PATCH(req({ name: 'Family van' }, 'PATCH'), { params: { id: String(van) } })
    expect((await res.json()).name).toBe('Family van')
  })

  it('only a member reads the license plate', async () => {
    process.env.LICENSE_PLATE_KEY ??= 'a'.repeat(64)
    signIn(ann)
    await vehicleRoute.PATCH(req({ licensePlate: 'ABC123' }, 'PATCH'), { params: { id: String(van) } })
    signIn(eve)
    expect(await (await plateRoute.GET(new NextRequest('http://localhost/x'), { params: { id: String(van) } })).json()).toEqual({ plate: null })
    signIn(bob)
    expect(await (await plateRoute.GET(new NextRequest('http://localhost/x'), { params: { id: String(van) } })).json()).toEqual({ plate: 'ABC123' })
  })

  it('an outsider cannot change or delete a fill-up, and a member can', async () => {
    signIn(ann)
    const created = await (await fillupsRoute.POST(req({ vehicleId: van, date: '2026-11-01', odometer: 100, cost: 40, gallons: 10 }))).json()
    const params = { params: { id: String(created.id) } }
    signIn(eve)
    expect((await fillupIdRoute.PATCH(req({ cost: 1 }, 'PATCH'), params)).status).toBe(404)
    expect((await fillupIdRoute.DELETE(req(null, 'DELETE'), params)).status).toBe(404)
    signIn(bob)
    expect((await fillupIdRoute.PATCH(req({ cost: 50 }, 'PATCH'), params)).status).toBe(200)
    expect((await fillupIdRoute.DELETE(req(null, 'DELETE'), params)).status).toBe(200)
  })

  it('an outsider cannot export, import or read service records for a car', async () => {
    signIn(eve)
    const exportReq = new NextRequest(`http://localhost/x?format=json&dataset=all`)
    expect((await exportRoute.GET(exportReq, { params: { id: String(van) } })).status).toBe(404)
    expect((await importRoute.POST(req({ vehicleId: van, csv: 'date,odometer,cost,gallons\n2026-11-01,100,40,10' }))).status).toBe(404)
    expect((await maintenanceRoute.GET(new NextRequest(`http://localhost/x?vehicleId=${van}`))).status).toBe(404)
    expect((await maintenanceRoute.POST(req({ vehicleId: van, type: 'oil_change', date: '2026-11-01' }))).status).toBe(404)
    signIn(bob)
    expect((await exportRoute.GET(exportReq, { params: { id: String(van) } })).status).toBe(200)
  })

  it('delete is for the owner or the creator, and never the last car', async () => {
    signIn(bob)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(van) } })).status).toBe(403)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(truck) } })).status).toBe(404)

    signIn(ann)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(bike) } })).status).toBe(200)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), { params: { id: String(van) } })).status).toBe(400)
  })

  it('a first car stays active when a car that sorts earlier is added', async () => {
    const [{ id: zed }] = await holder.db.insert(schema.users).values({ name: 'Zed' }).returning()
    const [g] = await holder.db.insert(schema.garages).values({ createdBy: zed }).returning()
    await holder.db.insert(schema.garageMembers).values({ userId: zed, garageId: g.id })
    signIn(zed)
    await vehiclesRoute.POST(req({ name: 'Truck' }))
    await vehiclesRoute.POST(req({ name: 'Audi' }))
    const list = await (await vehiclesRoute.GET()).json()
    expect(list.map((v: any) => [v.name, v.isActive])).toEqual([['Audi', false], ['Truck', true]])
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
