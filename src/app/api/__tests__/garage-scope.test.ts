import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { eq } from 'drizzle-orm'
import type { Pool } from 'pg'
import * as schema from '@/db/schema'
import { listDashboardVehicles } from '@/lib/garage/access'
import { addCar, addFillup, addUser, openTestDb, resetDb, share, type Owner, type TestDb } from '@/lib/garage/__tests__/fixtures'

const { getCurrentUser, holder } = vi.hoisted(() => ({ getCurrentUser: vi.fn(), holder: { db: null as any } }))
vi.mock('@/lib/current-user', () => ({ getCurrentUser: () => getCurrentUser() }))
vi.mock('@/db', () => ({ get db() { return holder.db } }))

import * as vehiclesRoute from '../vehicles/route'
import * as vehicleRoute from '../vehicles/[id]/route'
import * as fillupsRoute from '../fillups/route'
import * as fillupIdRoute from '../fillups/[id]/route'
import * as importRoute from '../fillups/import/route'
import * as maintenanceRoute from '../maintenance/route'
import * as maintenanceIdRoute from '../maintenance/[id]/route'
import * as exportRoute from '../vehicles/[id]/export/route'
import * as plateRoute from '../vehicles/[id]/license-plate/route'

const url = process.env.TEST_DATABASE_URL
const req = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost/x', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const get = (path = '/x') => new NextRequest(`http://localhost${path}`)
const id = (n: number) => ({ params: { id: String(n) } })
const signIn = (who: Owner) => getCurrentUser.mockResolvedValue({ id: who.userId, isAdmin: false, disabledAt: null })
const fillupBody = (vehicleId: number, odometer = 2000) => ({ vehicleId, date: '2026-11-02', odometer, cost: 40, gallons: 10 })

describe.skipIf(!url)('routes enforce garage access levels', () => {
  let pool: Pool
  let db: TestDb
  // Ann owns the garage with Van and Bike. Bob has Log, Cat View, Dan Manage. Eve is an outsider with her own Truck.
  let ann: Owner, bob: Owner, cat: Owner, dan: Owner, eve: Owner
  let van: schema.Vehicle, bike: schema.Vehicle, truck: schema.Vehicle

  beforeAll(async () => {
    ({ pool, db } = await openTestDb(url!))
    holder.db = db
    process.env.LICENSE_PLATE_KEY ??= 'a'.repeat(64)
  })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await resetDb(db)
    ;[ann, bob, cat, dan, eve] = await Promise.all(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map(n => addUser(db, n)))
    van = await addCar(db, ann.garageId, ann.userId, 'Van')
    bike = await addCar(db, ann.garageId, ann.userId, 'Bike')
    truck = await addCar(db, eve.garageId, eve.userId, 'Truck')
    await share(db, ann.garageId, bob.userId, 'log')
    await share(db, ann.garageId, cat.userId, 'view')
    await share(db, ann.garageId, dan.userId, 'manage')
  })

  it('view user can read and export but not log or reveal the plate', async () => {
    signIn(ann)
    await vehicleRoute.PATCH(req({ licensePlate: 'ABC123' }, 'PATCH'), id(van.id))
    signIn(cat)
    const list = await (await vehiclesRoute.GET()).json()
    expect(list.map((v: any) => [v.name, v.level])).toEqual([['Bike', 'view'], ['Van', 'view']])
    expect((await exportRoute.GET(get('/x?format=json&dataset=all'), id(van.id))).status).toBe(200)
    expect((await maintenanceRoute.GET(get(`/x?vehicleId=${van.id}`))).status).toBe(200)
    expect((await plateRoute.GET(get(), id(van.id))).status).toBe(403)
    signIn(bob)
    expect(await (await plateRoute.GET(get(), id(van.id))).json()).toEqual({ plate: 'ABC123' })
  })

  it('view user cannot log', async () => {
    signIn(cat)
    expect((await fillupsRoute.POST(req(fillupBody(van.id)))).status).toBe(403)
    expect((await maintenanceRoute.POST(req({ vehicleId: van.id, type: 'oil_change', date: '2026-11-02' }))).status).toBe(403)
    expect((await importRoute.POST(req({ vehicleId: van.id, csv: 'date,odometer,cost,gallons\n2026-11-01,100,40,10' }))).status).toBe(403)
    expect((await vehicleRoute.PATCH(req({ isActive: true }, 'PATCH'), id(van.id))).status).toBe(403)
  })

  it('log user logs and edits only own entries', async () => {
    signIn(bob)
    const res = await fillupsRoute.POST(req(fillupBody(van.id)))
    expect(res.status).toBe(201)
    const mine = await res.json()
    expect(mine.createdBy).toBe(bob.userId)
    expect((await fillupIdRoute.PATCH(req({ cost: 41 }, 'PATCH'), id(mine.id))).status).toBe(200)

    const annsFillup = await addFillup(db, van.id, ann.userId, 3000)
    const legacy = await addFillup(db, van.id, null, 4000)
    expect((await fillupIdRoute.PATCH(req({ cost: 42 }, 'PATCH'), id(annsFillup.id))).status).toBe(403)
    expect((await fillupIdRoute.DELETE(req(null, 'DELETE'), id(legacy.id))).status).toBe(403)

    const [record] = await db.insert(schema.maintenance)
      .values({ vehicleId: van.id, type: 'oil_change', date: '2026-11-01', createdBy: ann.userId }).returning()
    expect((await maintenanceIdRoute.PATCH(req({ notes: 'x' }, 'PATCH'), id(record.id))).status).toBe(403)
    const created = await (await maintenanceRoute.POST(req({ vehicleId: van.id, type: 'oil_change', date: '2026-11-03' }))).json()
    expect(created.createdBy).toBe(bob.userId)
    expect((await maintenanceIdRoute.DELETE(req(null, 'DELETE'), id(created.id))).status).toBe(200)
  })

  it('saved service records come back with who added them', async () => {
    signIn(bob)
    const created = await (await maintenanceRoute.POST(req({ vehicleId: van.id, type: 'oil_change', date: '2026-11-03' }))).json()
    expect(created.addedBy).toBe('Bob')
    signIn(ann)
    const updated = await (await maintenanceIdRoute.PATCH(req({ notes: 'x' }, 'PATCH'), id(created.id))).json()
    expect(updated).toEqual(expect.objectContaining({ notes: 'x', addedBy: 'Bob' }))
  })

  it('manager edits any entry and car details; log user cannot edit cars', async () => {
    const annsFillup = await addFillup(db, van.id, ann.userId)
    signIn(dan)
    expect((await fillupIdRoute.PATCH(req({ cost: 50 }, 'PATCH'), id(annsFillup.id))).status).toBe(200)
    const renamed = await vehicleRoute.PATCH(req({ name: 'Family van' }, 'PATCH'), id(van.id))
    expect((await renamed.json()).name).toBe('Family van')
    signIn(bob)
    expect((await vehicleRoute.PATCH(req({ name: 'Mine' }, 'PATCH'), id(van.id))).status).toBe(403)
  })

  it('only manage and own delete cars, never the last', async () => {
    signIn(bob)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), id(bike.id))).status).toBe(403)
    signIn(dan)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), id(bike.id))).status).toBe(200)
    signIn(ann)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), id(van.id))).status).toBe(400)
  })

  it('outsider gets 404 everywhere', async () => {
    const fillup = await addFillup(db, van.id, ann.userId)
    signIn(eve)
    expect((await vehicleRoute.PATCH(req({ name: 'x' }, 'PATCH'), id(van.id))).status).toBe(404)
    expect((await vehicleRoute.DELETE(req(null, 'DELETE'), id(van.id))).status).toBe(404)
    expect((await plateRoute.GET(get(), id(van.id))).status).toBe(404)
    expect((await exportRoute.GET(get('/x?format=json'), id(van.id))).status).toBe(404)
    expect((await fillupsRoute.POST(req(fillupBody(van.id)))).status).toBe(404)
    expect(await (await fillupsRoute.GET(get(`/x?vehicleId=${van.id}`))).json()).toEqual([])
    expect((await fillupIdRoute.PATCH(req({ cost: 1 }, 'PATCH'), id(fillup.id))).status).toBe(404)
    expect((await maintenanceRoute.GET(get(`/x?vehicleId=${van.id}`))).status).toBe(404)
    expect((await importRoute.POST(req({ vehicleId: van.id, csv: 'date,odometer,cost,gallons' }))).status).toBe(404)
    const list = await (await vehiclesRoute.GET()).json()
    expect(list.map((v: any) => v.name)).toEqual(['Truck'])
  })

  it('import records who added the rows', async () => {
    signIn(bob)
    const res = await importRoute.POST(req({ vehicleId: van.id, csv: 'date,odometer,cost,gallons\n2026-11-01,100,40,10\n2026-11-08,400,40,10' }))
    expect((await res.json()).inserted).toBe(2)
    const rows = await db.select().from(schema.fillups).where(eq(schema.fillups.vehicleId, van.id))
    expect(rows.map(r => r.createdBy)).toEqual([bob.userId, bob.userId])
  })

  it('manager adds a car to a managed garage, log user cannot', async () => {
    signIn(dan)
    const res = await vehiclesRoute.POST(req({ name: 'Scooter', garageId: ann.garageId }))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual(expect.objectContaining({ garageId: ann.garageId, userId: dan.userId }))
    signIn(bob)
    expect((await vehiclesRoute.POST(req({ name: 'Moped', garageId: ann.garageId }))).status).toBe(403)
    signIn(eve)
    expect((await vehiclesRoute.POST(req({ name: 'Moped', garageId: ann.garageId }))).status).toBe(404)
    expect((await vehiclesRoute.POST(req({ name: 'Moped', garageId: 'abc' }))).status).toBe(400)
    const own = await (await vehiclesRoute.POST(req({ name: 'Moped' }))).json()
    expect(own.garageId).toBe(eve.garageId)
  })

  it('a first car stays active when a car that sorts earlier is added', async () => {
    const zed = await addUser(db, 'Zed')
    signIn(zed)
    await vehiclesRoute.POST(req({ name: 'Truck' }))
    await vehiclesRoute.POST(req({ name: 'Audi' }))
    const list = await (await vehiclesRoute.GET()).json()
    expect(list.map((v: any) => [v.name, v.isActive])).toEqual([['Audi', false], ['Truck', true]])
  })

  it('dashboard lists own cars plus a shared active car', async () => {
    signIn(bob)
    const scooter = await addCar(db, bob.garageId, bob.userId, 'Scooter')
    expect((await listDashboardVehicles(db as any, bob.userId)).map(v => [v.name, v.isActive])).toEqual([['Scooter', true]])
    expect((await vehicleRoute.PATCH(req({ isActive: true }, 'PATCH'), id(van.id))).status).toBe(200)
    expect((await listDashboardVehicles(db as any, bob.userId)).map(v => [v.name, v.isActive]))
      .toEqual([['Scooter', false], ['Van', true]])
    expect(scooter.garageId).toBe(bob.garageId)
    expect(truck.garageId).toBe(eve.garageId)
  })
})
