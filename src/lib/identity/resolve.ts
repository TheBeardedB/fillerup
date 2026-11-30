import type { IdentityRepo, SignInInput, SignInResult } from './types'

/**
 * The single sign-in decision for every provider. Order:
 *   1. existing linked account → sign in (refuse if a link intent targets another user)
 *   2. link intent → attach provider to the signed-in user
 *   3. invite → create user (or attach to the claim invite's user)
 *   4. otherwise refuse
 * Never matches on email.
 */
export async function resolveSignIn(input: SignInInput, repo: IdentityRepo): Promise<SignInResult> {
  const { provider, providerAccountId, now } = input

  const existing = await repo.findAccount(provider, providerAccountId)
  if (existing) {
    if (input.linkUserId != null && input.linkUserId !== existing.userId) {
      return { ok: false, reason: 'already_linked_elsewhere' }
    }
    const user = await repo.getUser(existing.userId)
    if (!user || user.disabledAt) return { ok: false, reason: 'disabled' }
    await repo.touchAccount(provider, providerAccountId, now, input.image ?? null)
    return { ok: true, userId: user.id, via: 'existing' }
  }

  if (input.linkUserId != null) {
    const user = await repo.getUser(input.linkUserId)
    if (!user || user.disabledAt) return { ok: false, reason: 'disabled' }
    await repo.addAccount({ userId: user.id, provider, providerAccountId, email: input.email, image: input.image ?? null })
    return { ok: true, userId: user.id, via: 'link' }
  }

  if (input.inviteTokenHash) {
    const invite = await repo.peekInvite(input.inviteTokenHash, now)
    if (!invite) return { ok: false, reason: 'not_invited' }
    if (invite.userId != null) {
      const target = await repo.getUser(invite.userId)
      if (!target || target.disabledAt) return { ok: false, reason: 'disabled' }
    }
    const redeemed = await repo.redeemInvite(
      input.inviteTokenHash,
      { provider, providerAccountId, email: input.email, name: input.name, image: input.image ?? null },
      now,
    )
    if (!redeemed) return { ok: false, reason: 'not_invited' }
    return { ok: true, userId: redeemed.userId, via: redeemed.claim ? 'claim' : 'invite' }
  }

  return { ok: false, reason: 'not_invited' }
}
