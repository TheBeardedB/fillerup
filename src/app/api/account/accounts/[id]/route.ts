import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { badRequest, notFound, parseId } from '@/lib/admin/http'
import { unauthorized } from '@/lib/account/http'
import { unlinkAccount } from '@/lib/account/service'

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return unauthorized()
  const id = parseId(params.id)
  if (id == null) return notFound()
  const result = await unlinkAccount(db, user.id, id)
  if (result === 'not_found') return notFound()
  if (result === 'last') return badRequest("You can't remove your only sign-in")
  return NextResponse.json({ ok: true })
}
