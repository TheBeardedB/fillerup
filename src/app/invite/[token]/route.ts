import { NextRequest, NextResponse } from 'next/server'
import { drizzleIdentityRepo } from '@/lib/identity/repo'
import { INVITE_COOKIE, INVITE_COOKIE_MAX_AGE, crossSiteCookie, hashToken } from '@/lib/identity/tokens'

export const dynamic = 'force-dynamic'

// Validates an invite link, stores the raw token in a short-lived cookie,
// and sends the visitor to /join to pick a provider. Redemption happens at sign-in.
export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const invite = await drizzleIdentityRepo.peekInvite(hashToken(params.token), new Date())
  if (!invite) return NextResponse.redirect(new URL('/join?error=InvalidInvite', req.url))

  const res = NextResponse.redirect(new URL('/join', req.url))
  res.cookies.set(INVITE_COOKIE, params.token, { ...crossSiteCookie, maxAge: INVITE_COOKIE_MAX_AGE })
  return res
}
