import type { AccountInput, IdentityRepo } from '../types'

type FakeUser = { id: number; isAdmin: boolean; disabledAt: Date | null; name: string | null; email: string | null; avatarAccountIndex?: number }
type FakeAccount = { userId: number; provider: string; providerAccountId: string; email: string | null; image: string | null; lastUsedAt: Date | null }
type FakeInvite = { tokenHash: string; userId: number | null; expiresAt: Date; usedAt: Date | null; revokedAt: Date | null; usedBy: number | null }

export class FakeRepo implements IdentityRepo {
  users: FakeUser[] = []
  accounts: FakeAccount[] = []
  invites: FakeInvite[] = []

  addUser(u: Partial<FakeUser> = {}): FakeUser {
    const user = { id: this.users.length + 1, isAdmin: false, disabledAt: null, name: null, email: null, ...u }
    this.users.push(user)
    return user
  }
  addInvite(i: Partial<FakeInvite> & { tokenHash: string }): FakeInvite {
    const inv = { userId: null, expiresAt: new Date('2100-01-01'), usedAt: null, revokedAt: null, usedBy: null, ...i }
    this.invites.push(inv)
    return inv
  }

  private validInvite(tokenHash: string, now: Date) {
    return this.invites.find(i => i.tokenHash === tokenHash && !i.usedAt && !i.revokedAt && i.expiresAt > now) ?? null
  }

  async findAccount(provider: string, providerAccountId: string) {
    const a = this.accounts.find(a => a.provider === provider && a.providerAccountId === providerAccountId)
    return a ? { userId: a.userId } : null
  }
  async getUser(id: number) {
    const u = this.users.find(u => u.id === id)
    if (!u) return null
    const mine = this.accounts.filter(a => a.userId === id)
    const chosen = u.avatarAccountIndex != null ? this.accounts[u.avatarAccountIndex] : undefined
    const recent = mine.filter(a => a.image).sort((a, b) => (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0))[0]
    return { id: u.id, isAdmin: u.isAdmin, disabledAt: u.disabledAt, image: (chosen?.userId === id && chosen.image) || recent?.image || null }
  }
  async touchAccount(provider: string, providerAccountId: string, now: Date, image?: string | null) {
    const a = this.accounts.find(a => a.provider === provider && a.providerAccountId === providerAccountId)
    if (a) { a.lastUsedAt = now; if (image) a.image = image }
  }
  async addAccount(a: { userId: number; provider: string; providerAccountId: string; email: string | null; image?: string | null }) {
    this.accounts.push({ ...a, image: a.image ?? null, lastUsedAt: null })
  }
  async redeemInvite(tokenHash: string, account: AccountInput, now: Date) {
    const inv = this.validInvite(tokenHash, now)
    if (!inv) return null
    const userId = inv.userId ?? this.addUser({ name: account.name, email: account.email }).id
    inv.usedAt = now
    inv.usedBy = userId
    await this.addAccount({ userId, provider: account.provider, providerAccountId: account.providerAccountId, email: account.email, image: account.image })
    return { userId, claim: inv.userId != null }
  }
  async peekInvite(tokenHash: string, now: Date) {
    const inv = this.validInvite(tokenHash, now)
    return inv ? { userId: inv.userId } : null
  }
}
