import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { createInvite, listInvites } from '@/lib/admin/service'
import { UnknownUserError } from '@/lib/admin/errors'
import { parseCreateInvite } from '@/lib/admin/validate'
import { badRequest, getAdmin, notFound, publicUrl, readJson } from '@/lib/admin/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await getAdmin())) return notFound()
  return NextResponse.json(await listInvites(db, new Date()))
}

export async function POST(req: NextRequest) {
  const admin = await getAdmin()
  if (!admin) return notFound()

  const parsed = parseCreateInvite(await readJson(req))
  if (!parsed.ok) return badRequest(parsed.error)

  try {
    const { id, token } = await createInvite(db, { ...parsed.value, createdBy: admin.id }, new Date())
    // The raw token is only ever returned here; the database keeps its hash.
    return NextResponse.json({ id, url: publicUrl(`/invite/${token}`) }, { status: 201 })
  } catch (err) {
    if (err instanceof UnknownUserError) return badRequest(err.message)
    throw err
  }
}
