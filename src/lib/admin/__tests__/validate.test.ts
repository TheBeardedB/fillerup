import { describe, it, expect } from 'vitest'
import { parseCreateInvite, inviteStatus } from '../validate'

describe('parseCreateInvite', () => {
  it('defaults to 7 days, no note, no claim user', () => {
    expect(parseCreateInvite({})).toEqual({ ok: true, value: { note: null, expiresInDays: 7, userId: null } })
  })
  it('accepts 1–30 days, a trimmed note and a claim user id', () => {
    expect(parseCreateInvite({ note: '  Mom ', expiresInDays: 30, userId: 3 }))
      .toEqual({ ok: true, value: { note: 'Mom', expiresInDays: 30, userId: 3 } })
  })
  it.each([0, 31, 1.5, '7', -1])('rejects expiresInDays %s', (d) => {
    expect(parseCreateInvite({ expiresInDays: d }).ok).toBe(false)
  })
  it('rejects a note over 200 characters and a bad user id', () => {
    expect(parseCreateInvite({ note: 'x'.repeat(201) }).ok).toBe(false)
    expect(parseCreateInvite({ userId: 'abc' }).ok).toBe(false)
  })
  it('counts a note by characters, so 200 emoji fit', () => {
    expect(parseCreateInvite({ note: '🚗'.repeat(200) }).ok).toBe(true)
    expect(parseCreateInvite({ note: '🚗'.repeat(201) }).ok).toBe(false)
  })
  it('rejects a non-object body', () => {
    expect(parseCreateInvite(null).ok).toBe(false)
  })
})

describe('inviteStatus', () => {
  const now = new Date('2026-12-01T00:00:00Z')
  const base = { usedAt: null, revokedAt: null, expiresAt: new Date('2026-12-05T00:00:00Z') }
  it('pending, used, revoked, expired', () => {
    expect(inviteStatus(base, now)).toBe('pending')
    expect(inviteStatus({ ...base, usedAt: now }, now)).toBe('used')
    expect(inviteStatus({ ...base, revokedAt: now }, now)).toBe('revoked')
    expect(inviteStatus({ ...base, expiresAt: new Date('2026-11-30T00:00:00Z') }, now)).toBe('expired')
  })
  it('used wins over a later revoke or expiry', () => {
    expect(inviteStatus({ usedAt: now, revokedAt: now, expiresAt: new Date('2026-01-01') }, now)).toBe('used')
  })
})
