import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, readJson } from '@/lib/admin/http'
import { unauthorized } from '@/lib/account/http'
import { configuredProviders } from '@/lib/providers'
import { LINK_COOKIE, LINK_COOKIE_MAX_AGE, crossSiteCookie, makeLinkCookie } from '@/lib/identity/tokens'

// Starts linking: marks the next provider sign-in (within 10 minutes) as "attach to this user".
// The client then calls signIn(provider); the NextAuth signIn callback consumes the cookie.
export async function POST(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return unauthorized()
  const body = await readJson(req) as { provider?: unknown } | undefined
  const provider = body?.provider
  if (typeof provider !== 'string' || !(configuredProviders() as string[]).includes(provider)) {
    return badRequest('Unknown provider')
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.set(LINK_COOKIE, makeLinkCookie(user.id, new Date()), { ...crossSiteCookie, maxAge: LINK_COOKIE_MAX_AGE })
  return res
}
