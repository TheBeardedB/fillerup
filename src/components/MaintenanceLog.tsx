'use client'
import { useState } from 'react'
import { format, parseISO, differenceInDays } from 'date-fns'
import type { Maintenance, Vehicle } from '@/db/schema'
import { can, canEditEntry, type Viewer } from '@/lib/garage/levels'
import { Button, Chip, EmptyState, Field, Panel, dateInputCls, inputCls, labelCls } from './ui'
import { RowActions } from './FillupTable'
import { cn, relativeDays } from '@/lib/utils'

type ServiceType = 'oil_change' | 'tire_rotation' | 'tire_change'

interface OilChangeDetails  { oilType?: string; filterBrand?: string; filterNumber?: string }
interface TireChangeDetails { tireBrand?: string; tireSize?: string; position?: string }
type Details = OilChangeDetails | TireChangeDetails | Record<string, never>

interface OilFilter { brand: string; number: string }

const TYPE_META: Record<ServiceType, { label: string; color: string; bg: string; border: string }> = {
  oil_change:    { label: 'Oil Change',    color: 'text-amber-400',  bg: 'bg-amber-900/20',  border: 'border-amber-900/40' },
  tire_rotation: { label: 'Tire Rotation', color: 'text-blue-400',   bg: 'bg-blue-900/20',   border: 'border-blue-900/40' },
  tire_change:   { label: 'Tire Change',   color: 'text-purple-400', bg: 'bg-purple-900/20', border: 'border-purple-900/40' },
}

const TIRE_POSITIONS: { value: string; label: string }[] = [
  { value: 'all',             label: 'All 4' },
  { value: 'front',           label: 'Front pair' },
  { value: 'rear',            label: 'Rear pair' },
  { value: 'driver front',    label: 'Driver front' },
  { value: 'passenger front', label: 'Passenger front' },
  { value: 'driver rear',     label: 'Driver rear' },
  { value: 'passenger rear',  label: 'Passenger rear' },
]

function parseDetails(json: string | null): Details {
  if (!json) return {}
  try { return JSON.parse(json) } catch { return {} }
}

function parseFilters(json: string | null): OilFilter[] {
  if (!json) return []
  try { return JSON.parse(json) } catch { return [] }
}

function daysAgo(dateStr: string) {
  return relativeDays(differenceInDays(new Date(), parseISO(dateStr)))
}

// ── Summary card ──────────────────────────────────────────────────────────────
function ServiceSummaryCard({
  type, records, currentOdo,
}: { type: ServiceType; records: Maintenance[]; currentOdo: number | null }) {
  const { label, color, bg, border } = TYPE_META[type]
  const last = [...records].reverse().find(r => r.type === type)

  const milesSince = last && currentOdo != null && last.odometer
    ? currentOdo - Number(last.odometer)
    : null

  return (
    <div className={cn('rounded-xl border p-4 flex sm:block items-baseline justify-between gap-3', border, bg)}>
      <div>
        <div className={cn('font-condensed text-xs tracking-[0.12em] uppercase mb-1', color)}>{label}</div>
        <div className="font-display text-2xl text-white leading-none">
          {last ? format(parseISO(last.date as string), 'MMM d, yyyy') : 'Not logged'}
        </div>
      </div>
      {last && (
        <div className="font-condensed text-sm text-gray-300 sm:mt-2 text-right sm:text-left">
          <div>{daysAgo(last.date as string)}</div>
          {milesSince != null && milesSince >= 0 && <div className="text-gray-400">{milesSince.toLocaleString()} mi since</div>}
        </div>
      )}
    </div>
  )
}

// ── Add / Edit form ───────────────────────────────────────────────────────────
function ServiceForm({
  vehicle,
  initial,
  onSave,
  onCancel,
}: {
  vehicle: Vehicle
  initial?: Maintenance
  onSave: (record: Maintenance) => void
  onCancel: () => void
}) {
  const vehicleFilters = parseFilters(vehicle.oilFilters)
  const fid = (k: string) => `svc-${initial?.id ?? 'new'}-${k}`

  const [type, setType] = useState<ServiceType>(
    (initial?.type as ServiceType) ?? 'oil_change'
  )
  const [form, setForm] = useState({
    date:     (initial?.date as string)     ?? new Date().toISOString().split('T')[0],
    odometer: initial?.odometer?.toString() ?? '',
    cost:     initial?.cost?.toString()     ?? '',
    notes:    initial?.notes               ?? '',
  })
  const initDetails = parseDetails(initial?.details ?? null)
  const [oilDetails,  setOilDetails]  = useState<OilChangeDetails>({
    oilType:      (initDetails as OilChangeDetails).oilType      ?? vehicle.oilType  ?? '',
    filterBrand:  (initDetails as OilChangeDetails).filterBrand  ?? '',
    filterNumber: (initDetails as OilChangeDetails).filterNumber ?? '',
  })
  const [tireDetails, setTireDetails] = useState<TireChangeDetails>({
    tireBrand: (initDetails as TireChangeDetails).tireBrand ?? '',
    tireSize:  (initDetails as TireChangeDetails).tireSize  ?? vehicle.tireSize ?? '',
    position:  (initDetails as TireChangeDetails).position  ?? 'all',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const details = type === 'oil_change'  ? JSON.stringify(oilDetails)
                    : type === 'tire_change' ? JSON.stringify(tireDetails)
                    : null

      const url    = initial ? `/api/maintenance/${initial.id}` : '/api/maintenance'
      const method = initial ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicleId: vehicle.id, type, ...form, details }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error ?? "Couldn't save this service record. Try again.")
      }
      onSave(await res.json())
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel className="p-5">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className={labelCls}>{initial ? 'Edit service' : 'Log service'}</p>

        {/* Type selector */}
        <div role="radiogroup" aria-label="Service type" className="grid grid-cols-3 gap-2">
          {(Object.keys(TYPE_META) as ServiceType[]).map(t => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => setType(t)}
              className={cn(
                'min-h-[44px] px-2 font-condensed text-xs tracking-wider uppercase rounded-xl border transition-colors',
                type === t
                  ? `${TYPE_META[t].bg} ${TYPE_META[t].border} ${TYPE_META[t].color}`
                  : 'border-line text-gray-400 hover:text-white',
              )}
            >
              {TYPE_META[t].label}
            </button>
          ))}
        </div>

        {/* Common fields */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" htmlFor={fid('date')}>
            <input id={fid('date')} type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className={cn(inputCls, dateInputCls)} required />
          </Field>
          <Field label="Odometer (mi)" htmlFor={fid('odo')}>
            <input id={fid('odo')} type="number" inputMode="numeric" value={form.odometer} onChange={e => setForm(f => ({ ...f, odometer: e.target.value }))} placeholder="94500" className={inputCls} />
          </Field>
          <Field label="Cost ($)" htmlFor={fid('cost')}>
            <input id={fid('cost')} type="number" inputMode="decimal" step="0.01" value={form.cost} onChange={e => setForm(f => ({ ...f, cost: e.target.value }))} placeholder="45.00" className={inputCls} />
          </Field>
          <Field label="Notes" htmlFor={fid('notes')}>
            <input id={fid('notes')} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional" className={inputCls} />
          </Field>
        </div>

        {/* Type-specific fields */}
        {type === 'oil_change' && (
          <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
            <Field label="Oil Type" htmlFor={fid('oil')} className="col-span-2">
              <input id={fid('oil')} value={oilDetails.oilType} onChange={e => setOilDetails(d => ({ ...d, oilType: e.target.value }))} placeholder={vehicle.oilType ?? '5W-30'} className={inputCls} />
            </Field>
            <Field label="Filter Brand" htmlFor={fid('fbrand')}>
              {vehicleFilters.length > 0 ? (
                <select
                  id={fid('fbrand')}
                  value={oilDetails.filterBrand}
                  onChange={e => {
                    const brand  = e.target.value
                    const number = vehicleFilters.find(f => f.brand === brand)?.number ?? ''
                    setOilDetails(d => ({ ...d, filterBrand: brand, filterNumber: number }))
                  }}
                  className={inputCls}
                >
                  <option value="">Select brand…</option>
                  {vehicleFilters.map(f => (
                    <option key={f.brand} value={f.brand}>{f.brand}</option>
                  ))}
                  <option value="other">Other</option>
                </select>
              ) : (
                <input id={fid('fbrand')} value={oilDetails.filterBrand} onChange={e => setOilDetails(d => ({ ...d, filterBrand: e.target.value }))} placeholder="Fram" className={inputCls} />
              )}
            </Field>
            <Field label="Filter Number" htmlFor={fid('fnum')}>
              <input id={fid('fnum')} value={oilDetails.filterNumber} onChange={e => setOilDetails(d => ({ ...d, filterNumber: e.target.value }))} placeholder="PH3614" className={inputCls} />
            </Field>
          </div>
        )}

        {type === 'tire_change' && (
          <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
            <Field label="Tire Brand" htmlFor={fid('tbrand')}>
              <input id={fid('tbrand')} value={tireDetails.tireBrand} onChange={e => setTireDetails(d => ({ ...d, tireBrand: e.target.value }))} placeholder="Michelin" className={inputCls} />
            </Field>
            <Field label="Tire Size" htmlFor={fid('tsize')}>
              <input id={fid('tsize')} value={tireDetails.tireSize} onChange={e => setTireDetails(d => ({ ...d, tireSize: e.target.value }))} placeholder={vehicle.tireSize ?? '265/70R16'} className={inputCls} />
            </Field>
            <div className="col-span-2 space-y-1.5">
              <p id={fid('pos')} className={labelCls}>Tires Replaced</p>
              <div role="radiogroup" aria-labelledby={fid('pos')} className="flex flex-wrap gap-2">
                {TIRE_POSITIONS.map(pos => (
                  <Chip
                    key={pos.value}
                    role="radio"
                    selected={tireDetails.position === pos.value}
                    onClick={() => setTireDetails(d => ({ ...d, position: pos.value }))}
                    className="text-xs px-3"
                  >
                    {pos.label}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button type="submit" variant="primary" disabled={saving} className="flex-1">
            {saving ? 'Saving…' : initial ? 'Save Changes' : 'Log Service'}
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Panel>
  )
}

// ── Record row ────────────────────────────────────────────────────────────────
function RecordRow({
  record,
  onEdit,
  onDelete,
  canEdit,
  addedBy,
}: { record: Maintenance; onEdit: () => void; onDelete: () => Promise<void>; canEdit: boolean; addedBy: string | null }) {
  const { label, color, bg, border } = TYPE_META[record.type as ServiceType]
  const details = parseDetails(record.details)
  const oil  = details as OilChangeDetails
  const tire = details as TireChangeDetails

  const tirePos = TIRE_POSITIONS.find(p => p.value === tire.position)?.label
  const detailText =
    record.type === 'oil_change'  ? [oil.oilType, oil.filterBrand && oil.filterNumber ? `${oil.filterBrand} ${oil.filterNumber}` : oil.filterBrand].filter(Boolean).join(' · ')
  : record.type === 'tire_change' ? [tire.tireSize, tire.tireBrand, tirePos].filter(Boolean).join(' · ')
  : null

  return (
    <li className="flex items-start gap-3 py-3">
      <div className="flex-1 min-w-0 space-y-1">
        {/* Line 1: type + date */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={cn('font-condensed text-xs tracking-[0.1em] uppercase border rounded-md px-2 py-0.5', bg, border, color)}>
            {label}
          </span>
          <span className="font-condensed text-base text-white whitespace-nowrap">
            {format(parseISO(record.date as string), 'MMM d, yyyy')}
          </span>
        </div>
        {/* Line 2: odometer + cost */}
        {(record.odometer || record.cost) && (
          <div className="font-condensed text-sm text-gray-400 flex gap-3">
            {record.odometer && <span>{Number(record.odometer).toLocaleString()} mi</span>}
            {record.cost && <span>${Number(record.cost).toFixed(2)}</span>}
          </div>
        )}
        {detailText && <div className="font-condensed text-sm text-gray-300">{detailText}</div>}
        {record.notes && <div className="text-sm text-gray-400 italic">{record.notes}</div>}
        {addedBy && <div className="text-xs text-gray-500">Added by {addedBy}</div>}
      </div>
      {canEdit && <RowActions compact onEdit={onEdit} onDelete={onDelete} />}
    </li>
  )
}

// ── Main export ───────────────────────────────────────────────────────────────
export function MaintenanceLog({
  vehicle,
  initialRecords,
  currentOdo: fillupOdo,
  viewer,
}: {
  vehicle: Vehicle
  initialRecords: (Maintenance & { addedBy?: string | null })[]
  viewer: Viewer
  /** Latest fill-up odometer; falls back to the highest service odometer. */
  currentOdo: number | null
}) {
  const [records, setRecords] = useState<(Maintenance & { addedBy?: string | null })[]>(initialRecords)
  const [showForm, setShowForm]   = useState(false)
  const [editRecord, setEditRecord] = useState<Maintenance | null>(null)
  const [error, setError] = useState('')

  const currentOdo = (() => {
    const withOdo = records.filter(r => r.odometer).map(r => Number(r.odometer))
    if (fillupOdo != null) withOdo.push(fillupOdo)
    return withOdo.length ? Math.max(...withOdo) : null
  })()

  async function handleDelete(id: number) {
    setError('')
    const res = await fetch(`/api/maintenance/${id}`, { method: 'DELETE' })
    if (!res.ok) { setError("Couldn't delete that record. Try again."); return }
    setRecords(rs => rs.filter(r => r.id !== id))
  }

  function handleSaved(record: Maintenance) {
    setRecords(rs => {
      const existing = rs.findIndex(r => r.id === record.id)
      if (existing >= 0) {
        const next = [...rs]
        next[existing] = record
        return next.sort((a, b) => (a.date as string).localeCompare(b.date as string))
      }
      return [...rs, record].sort((a, b) => (a.date as string).localeCompare(b.date as string))
    })
    setShowForm(false)
    setEditRecord(null)
  }

  const sorted = [...records].reverse()

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <ServiceSummaryCard type="oil_change"    records={records} currentOdo={currentOdo} />
        <ServiceSummaryCard type="tire_rotation" records={records} currentOdo={currentOdo} />
        <ServiceSummaryCard type="tire_change"   records={records} currentOdo={currentOdo} />
      </div>

      {can(viewer.level, 'log') && !showForm && !editRecord && (
        <Button variant="secondary" size="lg" className="w-full border-dashed" onClick={() => setShowForm(true)}>
          + Log Service
        </Button>
      )}

      {showForm && (
        <ServiceForm vehicle={vehicle} onSave={handleSaved} onCancel={() => setShowForm(false)} />
      )}

      {editRecord && (
        <ServiceForm vehicle={vehicle} initial={editRecord} onSave={handleSaved} onCancel={() => setEditRecord(null)} />
      )}

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      {sorted.length === 0 ? (
        <EmptyState
          title="No service records yet"
          body="Log oil changes, rotations and new tires to see when the next one is due."
        />
      ) : (
        <Panel className="px-4 sm:px-5">
          <ul className="divide-y divide-line">
            {sorted.map(r => (
              <RecordRow
                key={r.id}
                record={r}
                canEdit={canEditEntry(viewer.level, viewer.userId, r.createdBy)}
                addedBy={viewer.shared ? r.addedBy ?? null : null}
                onEdit={() => { setEditRecord(r); setShowForm(false) }}
                onDelete={() => handleDelete(r.id)}
              />
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
