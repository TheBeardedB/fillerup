import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { parseLinkCookie } from '@/lib/identity/tokens'

const { getCurrentUser, svc } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  svc: { unlinkAccount: vi.fn(), setAvatar: vi.fn(), listAccounts: vi.fn() },
}))
vi.mock('@/lib/current-user', () => ({ getCurrentUser: () => getCurrentUser() }))
vi.mock('@/db', () => ({ db: {} }))
vi.mock('@/lib/account/service', () => svc)

import * as linkRoute from '../link/route'
import * as accountIdRoute from '../accounts/[id]/route'
import * as avatarRoute from '../avatar/route'

process.env.NEXTAUTH_SECRET = 'test-secret'
const me = { id: 7, isAdmin: false, disabledAt: null }
const req = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost/x', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  getCurrentUser.mockReset()
  Object.values(svc).forEach(f => f.mockReset())
  process.env.GITHUB_ID = 'a'; process.env.GITHUB_SECRET = 'b'
  process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'd'
})

describe('account routes', () => {
  it('every route is 401 when signed out', async () => {
    getCurrentUser.mockResolvedValue(null)
    expect((await linkRoute.POST(req({ provider: 'google' }))).status).toBe(401)
    expect((await accountIdRoute.DELETE(req(null, 'DELETE'), { params: { id: '1' } })).status).toBe(401)
    expect((await avatarRoute.PATCH(req({ accountId: 1 }, 'PATCH'))).status).toBe(401)
  })

  it('link sets a signed fu_link cookie for the current user', async () => {
    getCurrentUser.mockResolvedValue(me)
    const res = await linkRoute.POST(req({ provider: 'google' }))
    expect(res.status).toBe(200)
    const cookie = res.cookies.get('fu_link')!
    expect(cookie.httpOnly).toBe(true)
    expect(cookie.maxAge).toBe(600)
    expect(parseLinkCookie(cookie.value, new Date())).toBe(me.id)
  })

  it('link refuses an unknown or unconfigured provider', async () => {
    getCurrentUser.mockResolvedValue(me)
    expect((await linkRoute.POST(req({ provider: 'myspace' }))).status).toBe(400)
    delete process.env.GOOGLE_CLIENT_SECRET
    expect((await linkRoute.POST(req({ provider: 'google' }))).status).toBe(400)
  })

  it('unlink is scoped to the current user and refuses the last account', async () => {
    getCurrentUser.mockResolvedValue(me)
    svc.unlinkAccount.mockResolvedValueOnce('last').mockResolvedValueOnce('not_found').mockResolvedValueOnce('ok')
    expect((await accountIdRoute.DELETE(req(null, 'DELETE'), { params: { id: '3' } })).status).toBe(400)
    expect((await accountIdRoute.DELETE(req(null, 'DELETE'), { params: { id: '4' } })).status).toBe(404)
    expect((await accountIdRoute.DELETE(req(null, 'DELETE'), { params: { id: '5' } })).status).toBe(200)
    expect(svc.unlinkAccount.mock.calls.map(c => [c[1], c[2]])).toEqual([[7, 3], [7, 4], [7, 5]])
    expect((await accountIdRoute.DELETE(req(null, 'DELETE'), { params: { id: 'x' } })).status).toBe(404)
  })

  it('avatar accepts an account id or null, scoped to the current user', async () => {
    getCurrentUser.mockResolvedValue(me)
    svc.setAvatar.mockResolvedValue('ok')
    expect((await avatarRoute.PATCH(req({ accountId: 3 }, 'PATCH'))).status).toBe(200)
    expect((await avatarRoute.PATCH(req({ accountId: null }, 'PATCH'))).status).toBe(200)
    expect(svc.setAvatar.mock.calls.map(c => [c[1], c[2]])).toEqual([[7, 3], [7, null]])
    expect((await avatarRoute.PATCH(req({ accountId: 'x' }, 'PATCH'))).status).toBe(400)
    svc.setAvatar.mockResolvedValue('no_image')
    expect((await avatarRoute.PATCH(req({ accountId: 3 }, 'PATCH'))).status).toBe(400)
    svc.setAvatar.mockResolvedValue('not_found')
    expect((await avatarRoute.PATCH(req({ accountId: 3 }, 'PATCH'))).status).toBe(404)
  })
})
