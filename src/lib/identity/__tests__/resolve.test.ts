import { describe, it, expect, beforeEach } from 'vitest'
import { resolveSignIn } from '../resolve'
import type { SignInInput } from '../types'
import { FakeRepo } from './fake-repo'

const NOW = new Date('2026-12-01T12:00:00Z')

function input(over: Partial<SignInInput> = {}): SignInInput {
  return {
    provider: 'github', providerAccountId: 'gh-1', email: 'a@example.com', name: 'A',
    inviteTokenHash: null, linkUserId: null, now: NOW, ...over,
  }
}

let repo: FakeRepo
beforeEach(() => { repo = new FakeRepo() })

describe('resolveSignIn', () => {
  it('existing account signs in', async () => {
    const u = repo.addUser()
    await repo.addAccount({ userId: u.id, provider: 'github', providerAccountId: 'gh-1', email: null })
    expect(await resolveSignIn(input(), repo)).toEqual({ ok: true, userId: u.id, via: 'existing' })
    expect(repo.accounts[0].lastUsedAt).toEqual(NOW)
  })

  it('existing account wins over invite', async () => {
    const u = repo.addUser()
    await repo.addAccount({ userId: u.id, provider: 'github', providerAccountId: 'gh-1', email: null })
    const inv = repo.addInvite({ tokenHash: 'h1' })
    const r = await resolveSignIn(input({ inviteTokenHash: 'h1' }), repo)
    expect(r).toEqual({ ok: true, userId: u.id, via: 'existing' })
    expect(inv.usedAt).toBeNull()
    expect(repo.users).toHaveLength(1)
  })

  it('disabled user refused', async () => {
    const u = repo.addUser({ disabledAt: new Date('2026-11-01') })
    await repo.addAccount({ userId: u.id, provider: 'github', providerAccountId: 'gh-1', email: null })
    expect(await resolveSignIn(input(), repo)).toEqual({ ok: false, reason: 'disabled' })
  })

  it('link attaches provider', async () => {
    const u = repo.addUser()
    const r = await resolveSignIn(input({ provider: 'google', providerAccountId: 'g-1', linkUserId: u.id }), repo)
    expect(r).toEqual({ ok: true, userId: u.id, via: 'link' })
    expect(repo.accounts).toEqual([expect.objectContaining({ userId: u.id, provider: 'google', providerAccountId: 'g-1' })])
  })

  it('link for a disabled user refused', async () => {
    const u = repo.addUser({ disabledAt: new Date('2026-11-01') })
    const r = await resolveSignIn(input({ provider: 'google', providerAccountId: 'g-1', linkUserId: u.id }), repo)
    expect(r).toEqual({ ok: false, reason: 'disabled' })
    expect(repo.accounts).toHaveLength(0)
  })

  it('link to account owned by another user refused', async () => {
    const a = repo.addUser()
    const b = repo.addUser()
    await repo.addAccount({ userId: b.id, provider: 'google', providerAccountId: 'g-1', email: null })
    const r = await resolveSignIn(input({ provider: 'google', providerAccountId: 'g-1', linkUserId: a.id }), repo)
    expect(r).toEqual({ ok: false, reason: 'already_linked_elsewhere' })
    expect(repo.accounts).toHaveLength(1)
    expect(repo.accounts[0].userId).toBe(b.id)
  })

  it('link to an account already on the same user just signs in', async () => {
    const a = repo.addUser()
    await repo.addAccount({ userId: a.id, provider: 'google', providerAccountId: 'g-1', email: null })
    const r = await resolveSignIn(input({ provider: 'google', providerAccountId: 'g-1', linkUserId: a.id }), repo)
    expect(r).toEqual({ ok: true, userId: a.id, via: 'existing' })
    expect(repo.accounts).toHaveLength(1)
  })

  it('invite creates user', async () => {
    const inv = repo.addInvite({ tokenHash: 'h1' })
    const r = await resolveSignIn(input({ provider: 'google', providerAccountId: 'g-9', inviteTokenHash: 'h1' }), repo)
    expect(r).toEqual({ ok: true, userId: 1, via: 'invite' })
    expect(repo.users).toHaveLength(1)
    expect(repo.accounts[0]).toEqual(expect.objectContaining({ userId: 1, provider: 'google', providerAccountId: 'g-9' }))
    expect(inv.usedAt).toEqual(NOW)
  })

  it('claim invite attaches to existing user', async () => {
    const owner = repo.addUser()
    repo.addInvite({ tokenHash: 'h1', userId: owner.id })
    const r = await resolveSignIn(input({ inviteTokenHash: 'h1' }), repo)
    expect(r).toEqual({ ok: true, userId: owner.id, via: 'claim' })
    expect(repo.users).toHaveLength(1)
  })

  it('claim invite for disabled user refused', async () => {
    const owner = repo.addUser({ disabledAt: new Date('2026-11-01') })
    const inv = repo.addInvite({ tokenHash: 'h1', userId: owner.id })
    expect(await resolveSignIn(input({ inviteTokenHash: 'h1' }), repo)).toEqual({ ok: false, reason: 'disabled' })
    expect(inv.usedAt).toBeNull()
    expect(repo.accounts).toHaveLength(0)
  })

  it('expired or revoked invite refused', async () => {
    repo.addInvite({ tokenHash: 'exp', expiresAt: new Date('2026-11-30T00:00:00Z') })
    repo.addInvite({ tokenHash: 'rev', revokedAt: new Date('2026-11-30T00:00:00Z') })
    repo.addInvite({ tokenHash: 'used', usedAt: new Date('2026-11-30T00:00:00Z') })
    for (const h of ['exp', 'rev', 'used', 'unknown']) {
      expect(await resolveSignIn(input({ inviteTokenHash: h }), repo)).toEqual({ ok: false, reason: 'not_invited' })
    }
    expect(repo.users).toHaveLength(0)
    expect(repo.accounts).toHaveLength(0)
  })

  it.each(['github', 'google', 'apple'])('no invite, no account refused (%s)', async (provider) => {
    repo.addUser({ email: 'a@example.com' }) // same email must not matter
    const r = await resolveSignIn(input({ provider, email: 'a@example.com' }), repo)
    expect(r).toEqual({ ok: false, reason: 'not_invited' })
    expect(repo.accounts).toHaveLength(0)
  })

  it('existing sign-in refreshes the account photo', async () => {
    const u = repo.addUser()
    await repo.addAccount({ userId: u.id, provider: 'github', providerAccountId: 'gh-1', email: null, image: 'https://old/a.png' })
    await resolveSignIn(input({ image: 'https://new/a.png' }), repo)
    expect(repo.accounts[0].image).toBe('https://new/a.png')
  })

  it('link and invite store the account photo', async () => {
    const u = repo.addUser()
    await resolveSignIn(input({ provider: 'google', providerAccountId: 'g-1', linkUserId: u.id, image: 'https://g/p.png' }), repo)
    repo.addInvite({ tokenHash: 'h9' })
    await resolveSignIn(input({ providerAccountId: 'gh-9', inviteTokenHash: 'h9', image: 'https://gh/p.png' }), repo)
    expect(repo.accounts.map(a => a.image)).toEqual(['https://g/p.png', 'https://gh/p.png'])
  })
})
