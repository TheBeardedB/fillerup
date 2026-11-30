export type SignInInput = {
  provider: string
  providerAccountId: string
  email: string | null
  name: string | null
  /** Provider profile photo (already checked with safeImageUrl). */
  image?: string | null
  /** SHA-256 hex of the fu_invite cookie value, if present. */
  inviteTokenHash: string | null
  /** User id from a verified, unexpired fu_link cookie, if present. */
  linkUserId: number | null
  now: Date
}

export type SignInResult =
  | { ok: true; userId: number; via: 'existing' | 'link' | 'invite' | 'claim' }
  | { ok: false; reason: 'disabled' | 'not_invited' | 'already_linked_elsewhere' }

export type AccountInput = {
  provider: string
  providerAccountId: string
  email: string | null
  name: string | null
  image?: string | null
}

export interface IdentityRepo {
  findAccount(provider: string, providerAccountId: string): Promise<{ userId: number } | null>
  /** `image` is the photo to show: the chosen account's, else the most recently used account's that has one. */
  getUser(id: number): Promise<{ id: number; isAdmin: boolean; disabledAt: Date | null; image: string | null } | null>
  /** Records a sign-in. A non-null image replaces the stored one; null keeps it. */
  touchAccount(provider: string, providerAccountId: string, now: Date, image?: string | null): Promise<void>
  addAccount(a: { userId: number; provider: string; providerAccountId: string; email: string | null; image?: string | null }): Promise<void>
  /**
   * Atomically: mark the invite used (only if unused, unrevoked and unexpired at `now`),
   * create a user if the invite has no userId, and add the account.
   * Returns null if the invite was not redeemable.
   */
  redeemInvite(tokenHash: string, account: AccountInput, now: Date): Promise<{ userId: number; claim: boolean } | null>
  /** Read-only validity check. */
  peekInvite(tokenHash: string, now: Date): Promise<{ userId: number | null } | null>
}
