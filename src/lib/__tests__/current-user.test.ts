import { describe, it, expect, vi, beforeEach } from 'vitest'

const getServerSession = vi.fn()
vi.mock('next-auth', () => ({ getServerSession: (...a: unknown[]) => getServerSession(...a) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

let rows: any[] = []
const insert = vi.fn()
vi.mock('@/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
    insert: (...a: unknown[]) => { insert(...a); throw new Error('insert not allowed') },
  },
}))

import { getCurrentUser } from '../current-user'

beforeEach(() => { rows = []; getServerSession.mockReset(); insert.mockReset() })

describe('getCurrentUser', () => {
  it('returns user by session id', async () => {
    getServerSession.mockResolvedValue({ user: { id: 7 } })
    rows = [{ id: 7, disabledAt: null }]
    expect(await getCurrentUser()).toEqual({ id: 7, disabledAt: null })
  })

  it('returns null for disabled', async () => {
    getServerSession.mockResolvedValue({ user: { id: 7 } })
    rows = [{ id: 7, disabledAt: new Date() }]
    expect(await getCurrentUser()).toBeNull()
  })

  it('returns null without session', async () => {
    getServerSession.mockResolvedValue(null)
    expect(await getCurrentUser()).toBeNull()
  })

  it('never inserts', async () => {
    getServerSession.mockResolvedValue({ user: { id: 99, email: 'new@example.com' } })
    rows = []
    expect(await getCurrentUser()).toBeNull()
    expect(insert).not.toHaveBeenCalled()
  })
})
