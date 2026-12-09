import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, forbidden, notFound, parseId, readJson } from '@/lib/admin/http'
import { garageLevel } from '@/lib/garage/access'
import { grantAccess, isAccessLevel, listAccess, listGrantableUsers } from '@/lib/garage/sharing'

// GET: the garage's access list and the people who could be added. Managers and the owner only.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const garageId = parseId(params.id)
  if (!garageId) return badRequest('Invalid garage id')
  if (!await garageLevel(db, user.id, garageId)) return notFound()

  const access = await listAccess(db, user.id, garageId)
  if (!access) return forbidden()
  return NextResponse.json({ access, grantable: await listGrantableUsers(db, user.id, garageId) })
}

// POST { userId, level }: give someone access to the garage.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const garageId = parseId(params.id)
  if (!garageId) return badRequest('Invalid garage id')
  const body = await readJson(req) as { userId?: unknown; level?: unknown } | undefined
  if (typeof body?.userId !== 'number' || !Number.isInteger(body.userId)) return badRequest('userId must be a user id')
  if (!isAccessLevel(body.level)) return badRequest('level must be view, log or manage')

  const result = await grantAccess(db, user.id, garageId, body.userId, body.level)
  if (result === 'not_found') return notFound()
  if (result === 'not_manager') return forbidden()
  if (result === 'owner_only') return forbidden('Only the garage owner can give Manage access')
  if (result === 'not_grantable') return badRequest('That person already has access or cannot be added')
  return NextResponse.json({ ok: true }, { status: 201 })
}
