import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, forbidden, notFound, parseId, readJson } from '@/lib/admin/http'
import { changeAccess, isAccessLevel, removeAccess } from '@/lib/garage/sharing'

type Params = { params: { id: string; userId: string } }

const respond = (result: 'ok' | 'not_found' | 'forbidden') =>
  result === 'ok' ? NextResponse.json({ ok: true })
    : result === 'not_found' ? notFound()
    : forbidden('Only the garage owner can change or remove a manager')

// PATCH { level }: change someone's access level.
export async function PATCH(req: NextRequest, { params }: Params) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const garageId = parseId(params.id)
  const userId = parseId(params.userId)
  if (!garageId || !userId) return badRequest('Invalid id')
  const body = await readJson(req) as { level?: unknown } | undefined
  if (!isAccessLevel(body?.level)) return badRequest('level must be view, log or manage')
  return respond(await changeAccess(db, user.id, garageId, userId, body.level))
}

// DELETE: remove someone's access.
export async function DELETE(_req: NextRequest, { params }: Params) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const garageId = parseId(params.id)
  const userId = parseId(params.userId)
  if (!garageId || !userId) return badRequest('Invalid id')
  return respond(await removeAccess(db, user.id, garageId, userId))
}
