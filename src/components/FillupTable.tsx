'use client'
import { useState, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { useSession } from 'next-auth/react'
import type { Fillup } from '@/db/schema'
import { fmt, fmtCurrency } from '@/lib/utils'

interface Props {
  data: Fillup[]
  /** Called with the vehicle's recalculated fill-ups after an edit or delete. */
  onChange?: (rows: Fillup[]) => void
}

const PAGE_SIZE = 50

export function FillupTable({ data, onChange }: Props) {
  const { data: session }     = useSession()
  const canEdit               = !!session && !!onChange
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
        placeholder="Filter by date or odometer…"
        value={search}
        onChange={e => { setSearch(e.target.value); setPage(0) }}
        className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-2 text-sm w-full max-w-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      <div className="overflow-x-auto rounded-2xl border border-gray-800">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 text-gray-400 text-xs uppercase tracking-wide">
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
              const rowCls = `border-t border-gray-800 ${i % 2 === 0 ? 'bg-gray-950' : 'bg-gray-900/40'} hover:bg-gray-800/60 transition-colors`
              if (editId === row.id) return (
                <EditRow key={row.id} row={row} className={rowCls} onSave={v => handleSave(row.id, v)} onCancel={() => { setEditId(null); setError(null) }} />
              )
              return (
                <tr key={row.id} className={rowCls}>
                  <td className="px-4 py-2.5 text-gray-300">
                    {row.date ? format(parseISO(row.date as string), 'MMM d, yyyy') : '—'}
                  </td>
                  <Td>{Number(row.odometer).toLocaleString()}</Td>
                  <Td>{fmtCurrency(row.cost)}</Td>
                  <Td>{fmt(row.gallons, 3)}</Td>
                  <Td>{fmt(row.milesTravelled, 0)}</Td>
                  <Td>{fmtCurrency(row.dolPerGallon)}</Td>
                  <Td>{fmt(row.milesPerGallon)}</Td>
                  {canEdit && (
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <RowActions onEdit={() => { setEditId(row.id); setError(null) }} onDelete={() => handleDelete(row.id)} />
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {pages > 1 && (
        <div className="flex items-center gap-3 text-sm text-gray-400">
          <button
            onClick={() => setPage(p => Math.max(0, p - 1))}
            disabled={page === 0}
            className="px-3 py-1 rounded-lg bg-gray-800 disabled:opacity-40 hover:bg-gray-700 transition-colors"
          >
            ← Prev
          </button>
          <span>Page {page + 1} of {pages}</span>
          <button
            onClick={() => setPage(p => Math.min(pages - 1, p + 1))}
            disabled={page === pages - 1}
            className="px-3 py-1 rounded-lg bg-gray-800 disabled:opacity-40 hover:bg-gray-700 transition-colors"
          >
            Next →
          </button>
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
  return <td className="px-4 py-2.5 text-right text-gray-300">{children}</td>
}

const btnCls = 'font-condensed text-[10px] tracking-widest uppercase border rounded-lg px-2 py-1 transition-colors'

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => Promise<boolean> }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy]       = useState(false)
  return (
    <div className="inline-flex items-center gap-1">
      <button onClick={onEdit} className={`${btnCls} text-gray-600 hover:text-white border-[#1e1e2e] hover:border-gray-600`}>Edit</button>
      {confirm ? (
        <>
          <button
            disabled={busy}
            onClick={async () => { setBusy(true); const ok = await onDelete(); setBusy(false); if (!ok) setConfirm(false) }}
            className={`${btnCls} text-red-400 border-red-900/50 disabled:opacity-50`}
          >
            {busy ? '…' : 'Confirm'}
          </button>
          <button onClick={() => setConfirm(false)} className={`${btnCls} text-gray-600 border-[#1e1e2e]`}>×</button>
        </>
      ) : (
        <button onClick={() => setConfirm(true)} className={`${btnCls} text-gray-600 hover:text-red-400 border-[#1e1e2e] hover:border-red-900/50`}>Del</button>
      )}
    </div>
  )
}

interface EditValues { date: string; odometer: string; cost: string; gallons: string }

function EditRow({
  row, className, onSave, onCancel,
}: { row: Fillup; className: string; onSave: (v: EditValues) => Promise<void>; onCancel: () => void }) {
  const [v, setV] = useState<EditValues>({
    date:     String(row.date),
    odometer: String(row.odometer),
    cost:     String(row.cost),
    gallons:  String(row.gallons),
  })
  const [saving, setSaving] = useState(false)
  const inputCls = 'w-full bg-[#0c0c0f] border border-[#1e1e2e] rounded-lg px-2 py-1 text-right text-white focus:outline-none focus:border-red-800'
  const set = (k: keyof EditValues) => (e: React.ChangeEvent<HTMLInputElement>) => setV(p => ({ ...p, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try { await onSave(v) } finally { setSaving(false) }
  }

  const formId = `fillup-edit-${row.id}`
  return (
    <tr className={className}>
      <td className="px-2 py-2">
        <form id={formId} onSubmit={submit} />
        <input form={formId} type="date" required value={v.date} onChange={set('date')} className={`${inputCls} text-left`} aria-label="Date" />
      </td>
      <td className="px-2 py-2"><input form={formId} type="number" step="0.1" min="0" required value={v.odometer} onChange={set('odometer')} className={inputCls} aria-label="Odometer" /></td>
      <td className="px-2 py-2"><input form={formId} type="number" step="0.01" min="0" required value={v.cost} onChange={set('cost')} className={inputCls} aria-label="Cost" /></td>
      <td className="px-2 py-2"><input form={formId} type="number" step="0.001" min="0" required value={v.gallons} onChange={set('gallons')} className={inputCls} aria-label="Gallons" /></td>
      <td colSpan={3} className="px-4 py-2 text-right text-xs text-gray-600">recalculated on save</td>
      <td className="px-4 py-2 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <button form={formId} type="submit" disabled={saving} className={`${btnCls} text-white border-red-900/50 bg-red-700/60 hover:bg-red-600 disabled:opacity-50`}>
            {saving ? '…' : 'Save'}
          </button>
          <button type="button" onClick={onCancel} className={`${btnCls} text-gray-600 border-[#1e1e2e]`}>Cancel</button>
        </div>
      </td>
    </tr>
  )
}
