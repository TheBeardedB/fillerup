import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { maintenance } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { getCurrentUser } from '@/lib/current-user'
import { forbidden, notFound } from '@/lib/admin/http'
import { entryEditVerdict } from '@/lib/garage/access'
import { getServiceRecord } from '@/lib/garage/detail'

async function editVerdict(id: number, userId: number) {
  const [row] = await db.select({ vehicleId: maintenance.vehicleId, createdBy: maintenance.createdBy })
    .from(maintenance).where(eq(maintenance.id, id))
  return row ? entryEditVerdict(db, userId, row) : 'not_found'
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id   = Number(params.id)
  const verdict = Number.isInteger(id) ? await editVerdict(id, user.id) : 'not_found'
  if (verdict === 'not_found') return notFound()
  if (verdict === 'forbidden') return forbidden('You can only change service records you added')

  const body = await req.json()
  const { type, date, odometer, cost, notes, details } = body

  await db.update(maintenance).set({
    ...(type     !== undefined && { type }),
    ...(date     !== undefined && { date }),
    ...(odometer !== undefined && { odometer: odometer ? String(odometer) : null }),
    ...(cost     !== undefined && { cost:     cost     ? String(cost)     : null }),
    ...(notes    !== undefined && { notes:    notes    || null }),
    ...(details  !== undefined && { details:  details  || null }),
  }).where(eq(maintenance.id, id))

  const updated = await getServiceRecord(db, id)
  return updated ? NextResponse.json(updated) : notFound()
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = Number(params.id)
  const verdict = Number.isInteger(id) ? await editVerdict(id, user.id) : 'not_found'
  if (verdict === 'not_found') return notFound()
  if (verdict === 'forbidden') return forbidden('You can only change service records you added')

  await db.delete(maintenance).where(eq(maintenance.id, id))
  return NextResponse.json({ ok: true })
}
