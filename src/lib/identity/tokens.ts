import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const INVITE_COOKIE = 'fu_invite'
export const LINK_COOKIE = 'fu_link'
export const INVITE_COOKIE_MAX_AGE = 30 * 60   // seconds
export const LINK_COOKIE_MAX_AGE = 10 * 60     // seconds

// SameSite=None so the cookie survives Apple's cross-site form POST back to the callback.
export const crossSiteCookie = { httpOnly: true, secure: true, sameSite: 'none', path: '/' } as const

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function generateInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, tokenHash: hashToken(token) }
}

function hmac(value: string): string {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set')
  return createHmac('sha256', secret).update(value).digest('base64url')
}

export function signValue(value: string): string {
  return `${value}.${hmac(value)}`
}

export function verifySignedValue(signed: string): string | null {
  const dot = signed.lastIndexOf('.')
  if (dot <= 0) return null
  const value = signed.slice(0, dot)
  const given = Buffer.from(signed.slice(dot + 1))
  const expected = Buffer.from(hmac(value))
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  return value
}

export function makeLinkCookie(userId: number, now: Date): string {
  const expiresAt = now.getTime() + LINK_COOKIE_MAX_AGE * 1000
  const nonce = randomBytes(8).toString('base64url')
  return signValue(`${userId}:${expiresAt}:${nonce}`)
}

/** Returns the user id if the cookie is authentic and unexpired. */
export function parseLinkCookie(raw: string | undefined | null, now: Date): number | null {
  if (!raw) return null
  const value = verifySignedValue(raw)
  if (!value) return null
  const [id, exp] = value.split(':')
  const userId = Number(id)
  if (!Number.isInteger(userId) || !(Number(exp) > now.getTime())) return null
  return userId
}
