import type { NextAuthOptions } from 'next-auth'
import GithubProvider from 'next-auth/providers/github'
import { cookies } from 'next/headers'
import { resolveSignIn } from '@/lib/identity/resolve'
import { drizzleIdentityRepo } from '@/lib/identity/repo'
import { INVITE_COOKIE, LINK_COOKIE, crossSiteCookie, hashToken, parseLinkCookie } from '@/lib/identity/tokens'

const REFUSAL_REDIRECT = {
  not_invited: '/login?error=NotInvited',
  disabled: '/login?error=Disabled',
  already_linked_elsewhere: '/account?error=AlreadyLinked',
} as const

function clearFlowCookies() {
  const jar = cookies()
  for (const name of [INVITE_COOKIE, LINK_COOKIE]) {
    if (jar.get(name)) jar.set(name, '', { ...crossSiteCookie, maxAge: 0 })
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    GithubProvider({
      clientId:     process.env.GITHUB_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
    }),
  ],
  callbacks: {
    // Every provider goes through the same decision; see src/lib/identity/resolve.ts.
    async signIn({ user, account }) {
      if (!account) return false
      const jar = cookies()
      const now = new Date()
      const invite = jar.get(INVITE_COOKIE)?.value
      const result = await resolveSignIn({
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        email: user.email?.toLowerCase().trim() || null,
        name: user.name ?? null,
        inviteTokenHash: invite ? hashToken(invite) : null,
        linkUserId: parseLinkCookie(jar.get(LINK_COOKIE)?.value, now),
        now,
      }, drizzleIdentityRepo)

      if (!result.ok) return REFUSAL_REDIRECT[result.reason]
      clearFlowCookies()
      return true
    },

    async jwt({ token, account }) {
      if (account) {
        const linked = await drizzleIdentityRepo.findAccount(account.provider, account.providerAccountId)
        const user = linked ? await drizzleIdentityRepo.getUser(linked.userId) : null
        token.userId = user?.id
        token.isAdmin = user?.isAdmin ?? false
      }
      return token
    },

    async session({ session, token }) {
      if (session.user && typeof token.userId === 'number') {
        session.user.id = token.userId
        session.user.isAdmin = token.isAdmin ?? false
      }
      return session
    },
  },
  pages: {
    signIn:  '/login',
    error:   '/login',
  },
}
