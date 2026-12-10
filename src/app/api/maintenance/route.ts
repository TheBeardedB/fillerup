import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { maintenance } from '@/db/schema'
import { asc, eq } from 'drizzle-orm'
import { getCurrentUser } from '@/lib/current-user'
import { forbidden, notFound } from '@/lib/admin/http'
import { can, vehicleAccess } from '@/lib/garage/access'
import { getServiceRecord } from '@/lib/garage/detail'

export async function GET(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const vehicleId = req.nextUrl.searchParams.get('vehicleId')
  if (!vehicleId) return NextResponse.json({ error: 'vehicleId required' }, { status: 400 })

  if (!await vehicleAccess(db, user.id, Number(vehicleId))) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })

  const rows = await db
    .select()
    .from(maintenance)
    .where(eq(maintenance.vehicleId, Number(vehicleId)))
    .orderBy(asc(maintenance.date))

  return NextResponse.json(rows)
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { vehicleId, type, date, odometer, cost, notes, details } = body

  if (!vehicleId || !type || !date) {
    return NextResponse.json({ error: 'vehicleId, type, and date are required' }, { status: 400 })
  }

  const access = await vehicleAccess(db, user.id, Number(vehicleId))
  if (!access) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  if (!can(access.level, 'log')) return forbidden()

  const [row] = await db.insert(maintenance).values({
    vehicleId: Number(vehicleId),
    createdBy: user.id,
    type,
    date,
    odometer: odometer ? String(odometer) : null,
    cost:     cost     ? String(cost)     : null,
    notes:    notes    || null,
    details:  details  || null,
  }).returning()

  const saved = await getServiceRecord(db, row.id)
  return saved ? NextResponse.json(saved, { status: 201 }) : notFound()
}
