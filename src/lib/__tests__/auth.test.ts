import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FakeRepo } from '@/lib/identity/__tests__/fake-repo'
import { hashToken, makeLinkCookie } from '@/lib/identity/tokens'

process.env.NEXTAUTH_SECRET = 'test-secret'

const jar = new Map<string, string>()
const set = vi.fn((name: string, value: string) => { if (value) jar.set(name, value); else jar.delete(name) })
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (n: string) => (jar.has(n) ? { value: jar.get(n) } : undefined), set }),
}))

let repo: FakeRepo
vi.mock('@/lib/identity/repo', () => ({ get drizzleIdentityRepo() { return repo } }))

import { authOptions, buildProviders } from '../auth'
const cb = authOptions.callbacks!

const ghAccount = { provider: 'github', providerAccountId: '12553295', type: 'oauth' } as any
const user = { id: 'x', email: 'Owner@Example.com', name: 'Owner' } as any

beforeEach(() => { repo = new FakeRepo(); jar.clear(); set.mockClear() })

describe('NextAuth callbacks', () => {
  it('claim invite cookie signs in the existing user and clears the cookie', async () => {
    const owner = repo.addUser({ isAdmin: true })
    repo.addInvite({ tokenHash: hashToken('tok'), userId: owner.id })
    jar.set('fu_invite', 'tok')

    expect(await cb.signIn!({ user, account: ghAccount } as any)).toBe(true)
    expect(jar.has('fu_invite')).toBe(false)

    const token = await cb.jwt!({ token: {}, account: ghAccount } as any)
    expect(token).toEqual({ userId: owner.id, isAdmin: true, picture: null })
    const session = await cb.session!({ session: { user: { name: 'Owner' } }, token } as any)
    expect((session as any).user).toEqual({ name: 'Owner', id: owner.id, isAdmin: true, image: null })
  })

  it('uninvited sign-in redirects to NotInvited', async () => {
    expect(await cb.signIn!({ user, account: ghAccount } as any)).toBe('/login?error=NotInvited')
  })

  it('link cookie for another owner redirects to AlreadyLinked', async () => {
    const a = repo.addUser()
    const b = repo.addUser()
    await repo.addAccount({ userId: b.id, provider: 'github', providerAccountId: '12553295', email: null })
    jar.set('fu_link', makeLinkCookie(a.id, new Date()))
    expect(await cb.signIn!({ user, account: ghAccount } as any)).toBe('/account?error=AlreadyLinked')
  })

  it('jwt refreshes isAdmin from the database between requests', async () => {
    const u = repo.addUser({ isAdmin: false })
    const token = await cb.jwt!({ token: { userId: u.id, isAdmin: true } } as any)
    expect(token).toEqual({ userId: u.id, isAdmin: false, picture: null })
  })

  it('jwt rejects a pre-migration token with no userId', async () => {
    await expect(cb.jwt!({ token: { email: 'owner@example.com' } } as any)).rejects.toThrow()
  })

  it('jwt rejects a token for a disabled or missing user', async () => {
    const u = repo.addUser({ disabledAt: new Date('2026-11-01') })
    await expect(cb.jwt!({ token: { userId: u.id } } as any)).rejects.toThrow()
    await expect(cb.jwt!({ token: { userId: 999 } } as any)).rejects.toThrow()
  })
})

describe('buildProviders', () => {
  const base = { GITHUB_ID: 'g', GITHUB_SECRET: 's' } as unknown as NodeJS.ProcessEnv
  it('has only GitHub when Google is not configured', () => {
    expect(buildProviders(base).map(p => p.id)).toEqual(['github'])
    expect(buildProviders({ ...base, GOOGLE_CLIENT_ID: 'id' }).map(p => p.id)).toEqual(['github'])
  })
  it('adds Google when both Google credentials are set', () => {
    expect(buildProviders({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec' }).map(p => p.id))
      .toEqual(['github', 'google'])
  })
})

it('a Google sign-in goes through the same invite path as GitHub', async () => {
  repo.addInvite({ tokenHash: hashToken('g-tok') })
  jar.set('fu_invite', 'g-tok')
  const google = { provider: 'google', providerAccountId: '1098765', type: 'oauth' } as any
  expect(await cb.signIn!({ user, account: google } as any)).toBe(true)
  expect(await cb.signIn!({ user, account: { ...google, providerAccountId: 'other' } } as any))
    .toBe('/login?error=NotInvited')
})

it('sign-in stores the provider photo and the session shows it', async () => {
  repo.addInvite({ tokenHash: hashToken('p-tok') })
  jar.set('fu_invite', 'p-tok')
  const withPhoto = { ...user, image: 'https://avatars.example/u.png' }
  expect(await cb.signIn!({ user: withPhoto, account: ghAccount } as any)).toBe(true)
  const token = await cb.jwt!({ token: {}, account: ghAccount } as any)
  expect(token.picture).toBe('https://avatars.example/u.png')
  const session = await cb.session!({ session: { user: {} }, token } as any)
  expect((session as any).user.image).toBe('https://avatars.example/u.png')
})

it('a non-https provider photo is dropped', async () => {
  repo.addInvite({ tokenHash: hashToken('q-tok') })
  jar.set('fu_invite', 'q-tok')
  await cb.signIn!({ user: { ...user, image: 'http://insecure/u.png' }, account: ghAccount } as any)
  expect(repo.accounts[0].image).toBeNull()
})

it('signing out clears a pending link or invite', async () => {
  jar.set('fu_link', makeLinkCookie(1, new Date()))
  jar.set('fu_invite', 'tok')
  await authOptions.events!.signOut!({ token: {} } as any)
  expect(jar.has('fu_link')).toBe(false)
  expect(jar.has('fu_invite')).toBe(false)
})
