// Sign-in providers shown on /login and /join, in display order. Each is shown only if
// the server has it configured (see buildProviders in src/lib/auth.ts).
export const PROVIDERS = [
  { id: 'github', label: 'GitHub' },
  { id: 'google', label: 'Google' },
] as const

export type ProviderId = (typeof PROVIDERS)[number]['id']

export const AUTH_ERROR_COPY: Record<string, string> = {
  NotInvited: 'You need an invite to sign up.',
  Disabled: 'This account has been disabled.',
  AlreadyLinked: 'That account is already linked to another user.',
  InvalidInvite: 'This invite has expired or was already used.',
  AccessDenied: 'You need an invite to sign up.',
}
