import { describe, it, expect, beforeAll } from 'vitest'
import { generateInviteToken, hashToken, signValue, verifySignedValue, makeLinkCookie, parseLinkCookie } from '../tokens'

beforeAll(() => { process.env.NEXTAUTH_SECRET = 'test-secret' })

describe('tokens', () => {
  it('hashToken is deterministic 64-char hex', () => {
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken('abc')).toBe(hashToken('abc'))
  })

  it('generateInviteToken hash matches hashToken(token)', () => {
    const { token, tokenHash } = generateInviteToken()
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/) // 32 bytes base64url
    expect(tokenHash).toBe(hashToken(token))
  })

  it('signed values round-trip', () => {
    expect(verifySignedValue(signValue('x:1'))).toBe('x:1')
  })

  it('tampered signature rejected', () => {
    const s = signValue('7:123:n')
    expect(verifySignedValue(s.replace(/^7/, '8'))).toBeNull()
    expect(verifySignedValue(s.slice(0, -2) + 'AA')).toBeNull()
    expect(verifySignedValue('garbage')).toBeNull()
  })

  it('link cookie returns user id until it expires', () => {
    const now = new Date('2026-12-01T12:00:00Z')
    const raw = makeLinkCookie(42, now)
    expect(parseLinkCookie(raw, now)).toBe(42)
    expect(parseLinkCookie(raw, new Date(now.getTime() + 9 * 60_000))).toBe(42)
    expect(parseLinkCookie(raw, new Date(now.getTime() + 11 * 60_000))).toBeNull()
    expect(parseLinkCookie(undefined, now)).toBeNull()
  })
})
