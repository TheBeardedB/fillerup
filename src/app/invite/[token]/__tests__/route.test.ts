import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const peekInvite = vi.fn()
vi.mock('@/lib/identity/repo', () => ({ drizzleIdentityRepo: { peekInvite: (...a: unknown[]) => peekInvite(...a) } }))

import { GET } from '../route'

// Behind Railway's proxy the request URL is the container's internal address.
const internal = (token: string) => new NextRequest(`http://localhost:8080/invite/${token}`)

beforeEach(() => {
  peekInvite.mockReset()
  process.env.NEXTAUTH_URL = 'https://fillerup.example.app'
})

describe('GET /invite/[token]', () => {
  it('valid invite redirects to /join on the public host and sets the cookie', async () => {
    peekInvite.mockResolvedValue({ userId: null })
    const res = await GET(internal('tok'), { params: { token: 'tok' } })
    expect(res.headers.get('location')).toBe('https://fillerup.example.app/join')
    expect(res.headers.get('set-cookie')).toMatch(/fu_invite=tok;.*HttpOnly.*SameSite=none/i)
  })

  it('invalid invite redirects to the error on the public host, no cookie', async () => {
    peekInvite.mockResolvedValue(null)
    const res = await GET(internal('bad'), { params: { token: 'bad' } })
    expect(res.headers.get('location')).toBe('https://fillerup.example.app/join?error=InvalidInvite')
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})
