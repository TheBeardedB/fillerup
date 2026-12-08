'use client'
import { useState, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import type { Fillup } from '@/db/schema'
import { canEditEntry, type Viewer } from '@/lib/garage/levels'
import { fmt, fmtCurrency } from '@/lib/utils'
import { Button, Field, dateInputCls, inputCls, labelCls } from './ui'
import { cn } from '@/lib/utils'

export type FillupRow = Fillup & { addedBy?: string | null }

interface Props {
  data: FillupRow[]
  viewer: Viewer
  /** Called with the vehicle's recalculated fill-ups after an edit or delete. */
  onChange?: (rows: FillupRow[]) => void
}

const PAGE_SIZE = 50

// The table's actions column only appears when the viewer may change at least one row.
const pageHasEditable = (rows: FillupRow[], viewer: Viewer) => rows.some(r => canEditEntry(viewer.level, viewer.userId, r.createdBy))

export function FillupTable({ data, viewer, onChange }: Props) {
  const canEditRow            = (row: FillupRow) => !!onChange && canEditEntry(viewer.level, viewer.userId, row.createdBy)
  const canEdit               = !!onChange && pageHasEditable(data, viewer)
  const [page, setPage]       = useState(0)
  const [search, setSearch]   = useState('')
  const [editId, setEditId]   = useState<number | null>(null)
  const [error, setError]     = useState<string | null>(null)

  async function mutate(id: number, init: RequestInit) {
    setError(null)
    const res = await fetch(`/api/fillups/${id}`, init)
    const body = await res.json().catch(() => ({}))
    if (!res.ok) { setError(body.error ?? 'Request failed'); return false }
    onChange?.(body.fillups)
    return true
  }

  const handleSave = async (id: number, values: EditValues) => {
    const ok = await mutate(id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    })
    if (ok) setEditId(null)
  }

  const handleDelete = (id: number) => mutate(id, { method: 'DELETE' })
  const startEdit    = (id: number) => { setEditId(id); setError(null) }
  const cancelEdit   = () => { setEditId(null); setError(null) }

  const sorted = useMemo(() => [...data].reverse(), [data])

  const filtered = useMemo(() => {
    if (!search) return sorted
    return sorted.filter(d =>
      d.date?.toString().includes(search) ||
      d.odometer?.toString().includes(search)
    )
  }, [sorted, search])

  const pages     = Math.ceil(filtered.length / PAGE_SIZE)
  const pageData  = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  return (
    <div className="space-y-4">
      <input
        type="search"
        aria-label="Filter fill-ups"
        placeholder="Filter by date or odometer"
        value={search}
        onChange={e => { setSearch(e.target.value); setPage(0) }}
        className={cn(inputCls, 'sm:max-w-xs')}
      />

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      {pageData.length === 0 && (
        <p className="text-center py-10 text-sm text-gray-400">
          {search ? 'No fill-ups match that filter.' : 'No fill-ups logged for this vehicle yet.'}
        </p>
      )}

      {/* Phones: one card per fill-up */}
      <ul className="sm:hidden bg-panel border border-line rounded-2xl divide-y divide-line">
        {pageData.map(row => (
          <li key={row.id} className="px-4 py-3">
            {editId === row.id ? (
              <EditCard row={row} onSave={v => handleSave(row.id, v)} onCancel={cancelEdit} />
            ) : (
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-condensed text-base text-white">
                      {row.date ? format(parseISO(row.date as string), 'MMM d, yyyy') : '—'}
                    </span>
                    <span className="font-display text-2xl leading-none text-white">
                      {fmt(row.milesPerGallon, 1)}
                      <span className="font-condensed text-xs text-gray-400 ml-1">mpg</span>
                    </span>
                  </div>
                  <div className="mt-1 font-condensed text-sm text-gray-400 flex flex-wrap gap-x-3">
                    <span>{Number(row.odometer).toLocaleString()} mi</span>
                    <span>{fmtCurrency(row.cost)}</span>
                    <span>{fmt(row.gallons, 3)} gal</span>
                    <span>{fmtCurrency(row.dolPerGallon)}/gal</span>
                  </div>
                  {viewer.shared && row.addedBy && <div className="mt-1 text-xs text-gray-500">Added by {row.addedBy}</div>}
                </div>
                {canEditRow(row) && <RowActions compact onEdit={() => startEdit(row.id)} onDelete={() => handleDelete(row.id)} />}
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* Tablet and up: full table */}
      <div className="hidden sm:block overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-panel text-gray-400 font-condensed text-xs uppercase tracking-wider">
              <Th>Date</Th>
              <Th right>Odometer</Th>
              <Th right>Cost</Th>
              <Th right>Gallons</Th>
              <Th right>Miles</Th>
              <Th right>$/Gal</Th>
              <Th right>MPG</Th>
              {canEdit && <Th right><span className="sr-only">Actions</span></Th>}
            </tr>
          </thead>
          <tbody>
            {pageData.map((row, i) => {
              const rowCls = `border-t border-line ${i % 2 === 0 ? 'bg-ink' : 'bg-panel/60'} hover:bg-white/5 transition-colors`
              if (editId === row.id) return (
                <EditRow key={row.id} row={row} className={rowCls} onSave={v => handleSave(row.id, v)} onCancel={cancelEdit} />
              )
              return (
                <tr key={row.id} className={rowCls}>
                  <td className="px-4 py-2.5 text-gray-200">
                    {row.date ? format(parseISO(row.date as string), 'MMM d, yyyy') : '—'}
                    {viewer.shared && row.addedBy && <div className="text-xs text-gray-500">Added by {row.addedBy}</div>}
                  </td>
                  <Td>{Number(row.odometer).toLocaleString()}</Td>
                  <Td>{fmtCurrency(row.cost)}</Td>
                  <Td>{fmt(row.gallons, 3)}</Td>
                  <Td>{fmt(row.milesTravelled, 0)}</Td>
                  <Td>{fmtCurrency(row.dolPerGallon)}</Td>
                  <Td>{fmt(row.milesPerGallon)}</Td>
                  {canEdit && (
                    <td className="px-4 py-1.5 text-right whitespace-nowrap">
                      {canEditRow(row) && <RowActions onEdit={() => startEdit(row.id)} onDelete={() => handleDelete(row.id)} />}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between sm:justify-start gap-3 text-sm text-gray-400">
          <Button size="sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>← Newer</Button>
          <span>Page {page + 1} of {pages}</span>
          <Button size="sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page === pages - 1}>Older →</Button>
        </div>
      )}
    </div>
  )
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`px-4 py-3 font-medium ${right ? 'text-right' : 'text-left'}`}>
      {children}
    </th>
  )
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-2.5 text-right text-gray-200 tabular-nums">{children}</td>
}

/** Edit + two-step delete. `compact` stacks them for the phone card layout. */
export function RowActions({ onEdit, onDelete, compact }: {
  onEdit: () => void
  onDelete: () => Promise<boolean> | Promise<void> | void
  compact?: boolean
}) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy]       = useState(false)

  async function doDelete() {
    setBusy(true)
    const ok = await onDelete()
    setBusy(false)
    if (ok === false) setConfirm(false)
  }

  return (
    <div className={cn('flex gap-1 shrink-0', compact ? 'flex-col items-stretch' : 'inline-flex items-center')}>
      {confirm ? (
        <>
          <Button size="sm" variant="destructive" disabled={busy} onClick={doDelete}>
            {busy ? 'Deleting…' : 'Delete'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
        </>
      ) : (
        <>
          <Button size="sm" onClick={onEdit}>Edit</Button>
          <Button size="sm" variant="ghost" className="hover:text-red-400" onClick={() => setConfirm(true)}>Delete</Button>
        </>
      )}
    </div>
  )
}

interface EditValues { date: string; odometer: string; cost: string; gallons: string }

function useEditState(row: Fillup, onSave: (v: EditValues) => Promise<void>) {
  const [v, setV] = useState<EditValues>({
    date:     String(row.date),
    odometer: String(row.odometer),
    cost:     String(row.cost),
    gallons:  String(row.gallons),
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof EditValues) => (e: React.ChangeEvent<HTMLInputElement>) => setV(p => ({ ...p, [k]: e.target.value }))
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try { await onSave(v) } finally { setSaving(false) }
  }
  return { v, set, saving, submit }
}

function EditCard({ row, onSave, onCancel }: { row: Fillup; onSave: (v: EditValues) => Promise<void>; onCancel: () => void }) {
  const { v, set, saving, submit } = useEditState(row, onSave)
  const id = (k: string) => `fillup-${row.id}-${k}`
  return (
    <form onSubmit={submit} className="space-y-3">
      <p className={labelCls}>Edit fill-up</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" htmlFor={id('date')} className="col-span-2">
          <input id={id('date')} type="date" required value={v.date} onChange={set('date')} className={cn(inputCls, dateInputCls)} />
        </Field>
        <Field label="Odometer" htmlFor={id('odo')} className="col-span-2">
          <input id={id('odo')} type="number" inputMode="decimal" step="0.1" min="0" required value={v.odometer} onChange={set('odometer')} className={inputCls} />
        </Field>
        <Field label="Cost ($)" htmlFor={id('cost')}>
          <input id={id('cost')} type="number" inputMode="decimal" step="0.01" min="0" required value={v.cost} onChange={set('cost')} className={inputCls} />
        </Field>
        <Field label="Gallons" htmlFor={id('gal')}>
          <input id={id('gal')} type="number" inputMode="decimal" step="0.001" min="0" required value={v.gallons} onChange={set('gallons')} className={inputCls} />
        </Field>
      </div>
      <p className="text-xs text-gray-400">Miles, $/gal and MPG are recalculated when you save.</p>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={saving} className="flex-1">{saving ? 'Saving…' : 'Save'}</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

function EditRow({
  row, className, onSave, onCancel,
}: { row: Fillup; className: string; onSave: (v: EditValues) => Promise<void>; onCancel: () => void }) {
  const { v, set, saving, submit } = useEditState(row, onSave)
  const cellInput = 'w-full bg-ink border border-line rounded-lg px-2 py-1.5 text-right text-white focus:outline-none focus:border-red-600'
  const formId = `fillup-edit-${row.id}`
  return (
    <tr className={className}>
      <td className="px-2 py-2">
        <form id={formId} onSubmit={submit} />
        <input form={formId} type="date" required value={v.date} onChange={set('date')} className={`${cellInput} text-left`} aria-label="Date" />
      </td>
      <td className="px-2 py-2"><input form={formId} type="number" step="0.1" min="0" required value={v.odometer} onChange={set('odometer')} className={cellInput} aria-label="Odometer" /></td>
      <td className="px-2 py-2"><input form={formId} type="number" step="0.01" min="0" required value={v.cost} onChange={set('cost')} className={cellInput} aria-label="Cost" /></td>
      <td className="px-2 py-2"><input form={formId} type="number" step="0.001" min="0" required value={v.gallons} onChange={set('gallons')} className={cellInput} aria-label="Gallons" /></td>
      <td colSpan={3} className="px-4 py-2 text-right text-xs text-gray-400">recalculated on save</td>
      <td className="px-4 py-2 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <Button form={formId} type="submit" size="sm" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </td>
    </tr>
  )
}
