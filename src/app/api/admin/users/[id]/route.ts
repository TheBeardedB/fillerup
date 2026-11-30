import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { setUserDisabled } from '@/lib/admin/service'
import { badRequest, getAdmin, notFound, parseId, readJson } from '@/lib/admin/http'

// PATCH { disabled: boolean }. Users are never deleted.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdmin()
  if (!admin) return notFound()
  const id = parseId(params.id)
  if (!id) return badRequest('Invalid user id')
  if (id === admin.id) return badRequest("You can't disable your own account")

  const body = await readJson(req) as { disabled?: unknown } | undefined
  if (typeof body?.disabled !== 'boolean') return badRequest('disabled must be true or false')

  if (!(await setUserDisabled(db, id, body.disabled, new Date()))) return notFound()
  return NextResponse.json({ ok: true })
}
