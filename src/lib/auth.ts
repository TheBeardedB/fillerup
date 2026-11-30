import type { NextAuthOptions } from 'next-auth'
import GithubProvider from 'next-auth/providers/github'
import GoogleProvider from 'next-auth/providers/google'
import { cookies } from 'next/headers'
import { configuredProviders } from '@/lib/providers'
import { safeImageUrl } from '@/lib/identity/image'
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

// Each provider switches on when its credentials are set (see configuredProviders), so a
// deploy can ship before an OAuth client exists. All of them share the same signIn path.
export function buildProviders(env: NodeJS.ProcessEnv = process.env): NextAuthOptions['providers'] {
  const factories = {
    github: () => GithubProvider({ clientId: env.GITHUB_ID!, clientSecret: env.GITHUB_SECRET! }),
    google: () => GoogleProvider({ clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! }),
  }
  return configuredProviders(env).map(id => factories[id]())
}

export const authOptions: NextAuthOptions = {
  providers: buildProviders(),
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
        image: safeImageUrl(user.image),
        inviteTokenHash: invite ? hashToken(invite) : null,
        linkUserId: parseLinkCookie(jar.get(LINK_COOKIE)?.value, now),
        now,
      }, drizzleIdentityRepo)

      if (!result.ok) return REFUSAL_REDIRECT[result.reason]
      clearFlowCookies()
      return true
    },

    // Runs on sign-in (with `account`) and on every session read. Re-checking the user each
    // time means a disabled user, or a token minted before user ids were in the session, is
    // rejected; next-auth then clears the session cookie. It also keeps isAdmin current.
    async jwt({ token, account }) {
      const userId = account
        ? (await drizzleIdentityRepo.findAccount(account.provider, account.providerAccountId))?.userId
        : token.userId
      if (typeof userId !== 'number') throw new Error('Session has no user id')
      const user = await drizzleIdentityRepo.getUser(userId)
      if (!user || user.disabledAt) throw new Error('User is missing or disabled')
      token.userId = user.id
      token.isAdmin = user.isAdmin
      token.picture = user.image
      return token
    },

    async session({ session, token }) {
      if (session.user && typeof token.userId === 'number') {
        session.user.id = token.userId
        session.user.isAdmin = token.isAdmin ?? false
        session.user.image = token.picture ?? null
      }
      return session
    },
  },
  events: {
    // A pending link or invite must not outlive the session that started it: otherwise the
    // next person to sign in on this browser within 10 minutes would be attached to this user.
    async signOut() {
      clearFlowCookies()
    },
  },
  pages: {
    signIn:  '/login',
    error:   '/login',
  },
}
