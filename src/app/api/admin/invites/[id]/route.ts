import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { revokeInvite } from '@/lib/admin/service'
import { badRequest, getAdmin, notFound, parseId } from '@/lib/admin/http'

// DELETE revokes; the row is kept for the history.
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await getAdmin())) return notFound()
  const id = parseId(params.id)
  if (!id) return badRequest('Invalid invite id')
  if (!(await revokeInvite(db, id, new Date()))) return notFound()
  return NextResponse.json({ ok: true })
}
