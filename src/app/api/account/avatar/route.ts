import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, notFound, readJson } from '@/lib/admin/http'
import { unauthorized } from '@/lib/account/http'
import { setAvatar } from '@/lib/account/service'

// Body: { accountId: number } to pick that account's photo, or { accountId: null } for automatic.
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return unauthorized()
  const body = await readJson(req) as { accountId?: unknown } | undefined
  const accountId = body?.accountId
  if (accountId !== null && !(typeof accountId === 'number' && Number.isInteger(accountId) && accountId > 0)) {
    return badRequest('accountId must be an account id or null')
  }
  const result = await setAvatar(db, user.id, accountId)
  if (result === 'not_found') return notFound()
  if (result === 'no_image') return badRequest('That account has no photo')
  return NextResponse.json({ ok: true })
}
