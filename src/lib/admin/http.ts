import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import type { User } from '@/db/schema'

/**
 * The signed-in admin, read fresh from the database (not the session token), or null.
 * Admin routes answer 404 rather than 403 so they don't advertise themselves.
 */
export async function getAdmin(): Promise<User | null> {
  const user = await getCurrentUser()
  return user?.isAdmin ? user : null
}

export const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404 })
export const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 })
export const forbidden = (error = 'Your access to this garage does not allow that') => NextResponse.json({ error }, { status: 403 })

export function parseId(raw: string): number | null {
  // Ids are Postgres int4 serials; anything else can't name a row.
  if (!/^[1-9]\d{0,9}$/.test(raw)) return null
  const n = Number(raw)
  return n <= 2147483647 ? n : null
}

export async function readJson(req: Request): Promise<unknown> {
  try { return await req.json() } catch { return undefined }
}

export function publicUrl(path: string): string {
  const base = (process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/$/, '')
  return `${base}${path}`
}
