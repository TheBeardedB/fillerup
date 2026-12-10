import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { eq } from 'drizzle-orm'
import type { Pool } from 'pg'
import * as schema from '@/db/schema'
import { addCar, addUser, openTestDb, resetDb, share, type Owner, type TestDb } from '@/lib/garage/__tests__/fixtures'

const { getCurrentUser, holder } = vi.hoisted(() => ({ getCurrentUser: vi.fn(), holder: { db: null as any } }))
vi.mock('@/lib/current-user', () => ({ getCurrentUser: () => getCurrentUser() }))
vi.mock('@/db', () => ({ get db() { return holder.db } }))

import * as accessRoute from '../[id]/access/route'
import * as accessUserRoute from '../[id]/access/[userId]/route'
import * as leaveRoute from '../[id]/leave/route'
import * as garagesRoute from '../route'

const url = process.env.TEST_DATABASE_URL
const body = (data: unknown, method = 'POST') =>
  new NextRequest('http://localhost/x', { method, body: JSON.stringify(data), headers: { 'content-type': 'application/json' } })
const bare = (method = 'GET') => new NextRequest('http://localhost/x', { method })
const signIn = (who: Owner | null) => getCurrentUser.mockResolvedValue(who && { id: who.userId, isAdmin: false, disabledAt: null })

describe.skipIf(!url)('garage access routes', () => {
  let pool: Pool
  let db: TestDb
  let ann: Owner, bob: Owner, dan: Owner, eve: Owner
  const g = (garageId: number) => ({ params: { id: String(garageId) } })
  const gu = (garageId: number, userId: number | string) => ({ params: { id: String(garageId), userId: String(userId) } })

  beforeAll(async () => { ({ pool, db } = await openTestDb(url!)); holder.db = db })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await resetDb(db)
    ;[ann, bob, dan, eve] = await Promise.all(['Ann', 'Bob', 'Dan', 'Eve'].map(n => addUser(db, n)))
    await share(db, ann.garageId, dan.userId, 'manage')
  })

  it('every route is 401 when signed out', async () => {
    signIn(null)
    expect((await accessRoute.GET(bare(), g(ann.garageId))).status).toBe(401)
    expect((await accessRoute.POST(body({ userId: bob.userId, level: 'view' }), g(ann.garageId))).status).toBe(401)
    expect((await accessUserRoute.PATCH(body({ level: 'log' }, 'PATCH'), gu(ann.garageId, bob.userId))).status).toBe(401)
    expect((await accessUserRoute.DELETE(bare('DELETE'), gu(ann.garageId, bob.userId))).status).toBe(401)
    expect((await leaveRoute.POST(bare('POST'), g(ann.garageId))).status).toBe(401)
  })

  it('GET lists access and grantable users for a manager, 403 below, 404 outside', async () => {
    signIn(dan)
    expect(await (await accessRoute.GET(bare(), g(ann.garageId))).json()).toEqual({
      access: [{ userId: dan.userId, label: 'Dan', level: 'manage', disabled: false }],
      grantable: [{ id: bob.userId, label: 'Bob' }, { id: eve.userId, label: 'Eve' }],
    })
    await share(db, ann.garageId, bob.userId, 'log')
    signIn(bob)
    expect((await accessRoute.GET(bare(), g(ann.garageId))).status).toBe(403)
    signIn(eve)
    expect((await accessRoute.GET(bare(), g(ann.garageId))).status).toBe(404)
  })

  it('POST, PATCH and DELETE map results to status codes', async () => {
    signIn(dan)
    expect((await accessRoute.POST(body({ userId: bob.userId, level: 'log' }), g(ann.garageId))).status).toBe(201)
    expect((await accessRoute.POST(body({ userId: bob.userId, level: 'log' }), g(ann.garageId))).status).toBe(400)
    expect((await accessRoute.POST(body({ userId: eve.userId, level: 'manage' }), g(ann.garageId))).status).toBe(403)
    expect((await accessUserRoute.PATCH(body({ level: 'view' }, 'PATCH'), gu(ann.garageId, bob.userId))).status).toBe(200)
    expect((await accessUserRoute.PATCH(body({ level: 'view' }, 'PATCH'), gu(ann.garageId, eve.userId))).status).toBe(404)
    expect((await accessUserRoute.DELETE(bare('DELETE'), gu(ann.garageId, bob.userId))).status).toBe(200)
    signIn(eve)
    expect((await accessRoute.POST(body({ userId: bob.userId, level: 'view' }), g(ann.garageId))).status).toBe(404)
  })

  it('403 says why: below Manage, or only the owner may touch Manage', async () => {
    await share(db, ann.garageId, bob.userId, 'log')
    await share(db, ann.garageId, eve.userId, 'manage')
    const frank = await addUser(db, 'Frank')
    signIn(bob)
    const belowManage = await accessRoute.POST(body({ userId: frank.userId, level: 'view' }), g(ann.garageId))
    expect(belowManage.status).toBe(403)
    expect((await belowManage.json()).error).not.toMatch(/owner/)
    const belowManageRemove = await accessUserRoute.DELETE(bare('DELETE'), gu(ann.garageId, dan.userId))
    expect(belowManageRemove.status).toBe(403)
    expect((await belowManageRemove.json()).error).not.toMatch(/owner/)
    signIn(dan)
    const ownerOnly = await accessRoute.POST(body({ userId: frank.userId, level: 'manage' }), g(ann.garageId))
    expect(ownerOnly.status).toBe(403)
    expect((await ownerOnly.json()).error).toMatch(/owner/)
    const managerOnManager = await accessUserRoute.DELETE(bare('DELETE'), gu(ann.garageId, eve.userId))
    expect(managerOnManager.status).toBe(403)
    expect((await managerOnManager.json()).error).toMatch(/owner/)
  })

  it('bad level or id is 400', async () => {
    signIn(ann)
    expect((await accessRoute.POST(body({ userId: bob.userId, level: 'own' }), g(ann.garageId))).status).toBe(400)
    expect((await accessRoute.POST(body({ userId: 'x', level: 'view' }), g(ann.garageId))).status).toBe(400)
    expect((await accessRoute.GET(bare(), g('abc' as any))).status).toBe(400)
    expect((await accessUserRoute.PATCH(body({ level: 'admin' }, 'PATCH'), gu(ann.garageId, dan.userId))).status).toBe(400)
    expect((await accessUserRoute.DELETE(bare('DELETE'), gu(ann.garageId, 'x'))).status).toBe(400)
  })

  it('a user leaves a shared garage; the owner cannot', async () => {
    signIn(dan)
    expect((await leaveRoute.POST(bare('POST'), g(ann.garageId))).status).toBe(200)
    expect(await db.select().from(schema.garageAccess)).toEqual([])
    signIn(ann)
    expect((await leaveRoute.POST(bare('POST'), g(ann.garageId))).status).toBe(404)
  })

  it('GET /api/garages never returns the encrypted plate', async () => {
    const van = await addCar(db, ann.garageId, ann.userId, 'Van')
    await db.update(schema.vehicles).set({ licensePlate: 'iv:tag:secret' }).where(eq(schema.vehicles.id, van.id))
    signIn(dan)
    const body = await (await garagesRoute.GET()).json()
    expect(body.shared[0].cars[0].licensePlate).toBe(true)
    expect(JSON.stringify(body)).not.toContain('secret')
  })
})
