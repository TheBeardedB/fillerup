import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { UnknownUserError } from '@/lib/admin/errors'

const { getCurrentUser, svc } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  svc: { createInvite: vi.fn(), listInvites: vi.fn(), revokeInvite: vi.fn(), listUsers: vi.fn(), setUserDisabled: vi.fn() },
}))
vi.mock('@/lib/current-user', () => ({ getCurrentUser: () => getCurrentUser() }))
vi.mock('@/db', () => ({ db: {} }))
vi.mock('@/lib/admin/service', () => svc)

import * as invitesRoute from '../invites/route'
import * as inviteIdRoute from '../invites/[id]/route'
import * as usersRoute from '../users/route'
import * as userIdRoute from '../users/[id]/route'

const admin = { id: 1, isAdmin: true, disabledAt: null }
const regular = { id: 2, isAdmin: false, disabledAt: null }
const json = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost/x', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  getCurrentUser.mockReset()
  Object.values(svc).forEach(f => f.mockReset())
  process.env.NEXTAUTH_URL = 'https://fillerup.example.app'
})

describe('admin routes', () => {
  it.each([null, regular])('non-admin gets 404 on every route (%o)', async (user) => {
    getCurrentUser.mockResolvedValue(user)
    const p = { params: { id: '5' } }
    const res = await Promise.all([
      invitesRoute.GET(), invitesRoute.POST(json({})), inviteIdRoute.DELETE(json(null, 'DELETE'), p),
      usersRoute.GET(), userIdRoute.PATCH(json({ disabled: true }, 'PATCH'), p),
    ])
    expect(res.map(r => r.status)).toEqual([404, 404, 404, 404, 404])
    Object.values(svc).forEach(f => expect(f).not.toHaveBeenCalled())
  })

  it('create returns the invite URL on the public host', async () => {
    getCurrentUser.mockResolvedValue(admin)
    svc.createInvite.mockResolvedValue({ id: 9, token: 'abc' })
    const res = await invitesRoute.POST(json({ note: 'Mom' }))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: 9, url: 'https://fillerup.example.app/invite/abc' })
    expect(svc.createInvite.mock.calls[0][1]).toEqual({ createdBy: 1, note: 'Mom', expiresInDays: 7, userId: null })
  })

  it('create rejects expiresInDays 31 with 400', async () => {
    getCurrentUser.mockResolvedValue(admin)
    const res = await invitesRoute.POST(json({ expiresInDays: 31 }))
    expect(res.status).toBe(400)
    expect(svc.createInvite).not.toHaveBeenCalled()
  })

  it('create for an unknown claim user is a 400', async () => {
    getCurrentUser.mockResolvedValue(admin)
    svc.createInvite.mockRejectedValue(new UnknownUserError(99))
    expect((await invitesRoute.POST(json({ userId: 99 }))).status).toBe(400)
  })

  it('other create errors are not reported as bad input, even if they mention a user', async () => {
    getCurrentUser.mockResolvedValue(admin)
    svc.createInvite.mockRejectedValue(new Error('relation "no users" does not exist'))
    await expect(invitesRoute.POST(json({}))).rejects.toThrow(/no users/)
  })

  it('revoke returns 404 when nothing was revoked', async () => {
    getCurrentUser.mockResolvedValue(admin)
    svc.revokeInvite.mockResolvedValue(false)
    expect((await inviteIdRoute.DELETE(json(null, 'DELETE'), { params: { id: '5' } })).status).toBe(404)
    svc.revokeInvite.mockResolvedValue(true)
    expect((await inviteIdRoute.DELETE(json(null, 'DELETE'), { params: { id: '5' } })).status).toBe(200)
  })

  it('an admin cannot disable themselves', async () => {
    getCurrentUser.mockResolvedValue(admin)
    const res = await userIdRoute.PATCH(json({ disabled: true }, 'PATCH'), { params: { id: '1' } })
    expect(res.status).toBe(400)
    expect(svc.setUserDisabled).not.toHaveBeenCalled()
  })

  it('disable requires a boolean and an existing user', async () => {
    getCurrentUser.mockResolvedValue(admin)
    expect((await userIdRoute.PATCH(json({ disabled: 'yes' }, 'PATCH'), { params: { id: '2' } })).status).toBe(400)
    svc.setUserDisabled.mockResolvedValue(false)
    expect((await userIdRoute.PATCH(json({ disabled: true }, 'PATCH'), { params: { id: '2' } })).status).toBe(404)
    svc.setUserDisabled.mockResolvedValue(true)
    expect((await userIdRoute.PATCH(json({ disabled: true }, 'PATCH'), { params: { id: '2' } })).status).toBe(200)
  })
})
