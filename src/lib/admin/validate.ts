export type CreateInviteInput = { note: string | null; expiresInDays: number; userId: number | null }
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

export const DEFAULT_INVITE_DAYS = 7
export const MAX_INVITE_DAYS = 30

export function parseCreateInvite(body: unknown): Parsed<CreateInviteInput> {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Body must be a JSON object' }
  const b = body as Record<string, unknown>

  const days = b.expiresInDays ?? DEFAULT_INVITE_DAYS
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > MAX_INVITE_DAYS) {
    return { ok: false, error: `expiresInDays must be a whole number from 1 to ${MAX_INVITE_DAYS}` }
  }

  let note: string | null = null
  if (b.note != null) {
    if (typeof b.note !== 'string') return { ok: false, error: 'note must be a string' }
    note = b.note.trim() || null
    if (note && Array.from(note).length > 200) return { ok: false, error: 'note must be at most 200 characters' }
  }

  let userId: number | null = null
  if (b.userId != null) {
    if (typeof b.userId !== 'number' || !Number.isInteger(b.userId) || b.userId <= 0) {
      return { ok: false, error: 'userId must be a positive integer' }
    }
    userId = b.userId
  }

  return { ok: true, value: { note, expiresInDays: days, userId } }
}

export type InviteStatus = 'pending' | 'used' | 'expired' | 'revoked'

export function inviteStatus(
  i: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
  now: Date,
): InviteStatus {
  if (i.usedAt) return 'used'
  if (i.revokedAt) return 'revoked'
  if (i.expiresAt <= now) return 'expired'
  return 'pending'
}
