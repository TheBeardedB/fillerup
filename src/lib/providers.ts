// Sign-in providers shown on /login and /join, in display order. Each is shown only if
// the server has it configured (see buildProviders in src/lib/auth.ts).
export const PROVIDERS = [
  { id: 'github', label: 'GitHub' },
  { id: 'google', label: 'Google' },
] as const

export type ProviderId = (typeof PROVIDERS)[number]['id']

const REQUIRED_ENV: Record<ProviderId, [string, string]> = {
  github: ['GITHUB_ID', 'GITHUB_SECRET'],
  google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
}

/** Server-only: providers whose credentials are set, in display order. */
export function configuredProviders(env: NodeJS.ProcessEnv = process.env): ProviderId[] {
  return PROVIDERS.map(p => p.id).filter(id => {
    const [a, b] = REQUIRED_ENV[id]
    if (env[a] && env[b]) return true
    if (env[a] || env[b]) console.warn(`[auth] ${id} sign-in is off: set both ${a} and ${b}`)
    return false
  })
}

export const AUTH_ERROR_COPY: Record<string, string> = {
  NotInvited: 'You need an invite to sign up.',
  Disabled: 'This account has been disabled.',
  AlreadyLinked: 'That account is already linked to another user.',
  InvalidInvite: 'This invite has expired or was already used.',
  AccessDenied: 'You need an invite to sign up.',
}
