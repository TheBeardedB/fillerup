import { NextRequest, NextResponse } from 'next/server'
import { drizzleIdentityRepo } from '@/lib/identity/repo'
import { INVITE_COOKIE, INVITE_COOKIE_MAX_AGE, crossSiteCookie, hashToken } from '@/lib/identity/tokens'

export const dynamic = 'force-dynamic'

// Validates an invite link, stores the raw token in a short-lived cookie,
// and sends the visitor to /join to pick a provider. Redemption happens at sign-in.
// Redirect on the public host. Behind Railway's proxy req.url is the container's
// internal address (http://localhost:8080), so prefer NEXTAUTH_URL.
function publicUrl(path: string, req: NextRequest): URL {
  return new URL(path, process.env.NEXTAUTH_URL || req.url)
}

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const invite = await drizzleIdentityRepo.peekInvite(hashToken(params.token), new Date())
  if (!invite) return NextResponse.redirect(publicUrl('/join?error=InvalidInvite', req))

  const res = NextResponse.redirect(publicUrl('/join', req))
  res.cookies.set(INVITE_COOKIE, params.token, { ...crossSiteCookie, maxAge: INVITE_COOKIE_MAX_AGE })
  return res
}
