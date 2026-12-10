import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, forbidden, notFound, parseId, readJson } from '@/lib/admin/http'
import { changeAccess, isAccessLevel, removeAccess, type Change } from '@/lib/garage/sharing'

type Params = { params: { id: string; userId: string } }

function respond(result: Change): NextResponse {
  switch (result) {
    case 'ok': return NextResponse.json({ ok: true })
    case 'not_found': return notFound()
    case 'not_manager': return forbidden()
    case 'owner_only': return forbidden('Only the garage owner can change or remove a manager')
  }
}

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

export async function DELETE(_req: NextRequest, { params }: Params) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const garageId = parseId(params.id)
  const userId = parseId(params.userId)
  if (!garageId || !userId) return badRequest('Invalid id')
  return respond(await removeAccess(db, user.id, garageId, userId))
}
