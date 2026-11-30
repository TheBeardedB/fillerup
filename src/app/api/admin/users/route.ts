import { NextResponse } from 'next/server'
import { db } from '@/db'
import { listUsers } from '@/lib/admin/service'
import { getAdmin, notFound } from '@/lib/admin/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await getAdmin())) return notFound()
  return NextResponse.json(await listUsers(db))
}
