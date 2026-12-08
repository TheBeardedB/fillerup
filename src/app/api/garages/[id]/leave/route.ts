import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, notFound, parseId } from '@/lib/admin/http'
import { leaveGarage } from '@/lib/garage/sharing'

// POST: the caller gives up their access to a garage shared with them.
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const garageId = parseId(params.id)
  if (!garageId) return badRequest('Invalid garage id')
  return await leaveGarage(db, user.id, garageId) === 'ok' ? NextResponse.json({ ok: true }) : notFound()
}
