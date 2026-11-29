'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button, EmptyState, Field, Panel, inputCls, labelCls } from '@/components/ui'
import { cn } from '@/lib/utils'

interface OilFilter { brand: string; number: string }

interface Vehicle {
  id: number
  name: string
  year: number | null
  make: string | null
  model: string | null
  trimLevel: string | null
  color: string | null
  licensePlate: true | null  // API never returns the real value
  initialMileage: number | null
  isActive: boolean
  fillupCount: number
  vehicleType: string | null
  engineType:  string | null
  oilType:     string | null
  tireSize:    string | null
  oilFilters:  string | null  // JSON text
}

const emptyForm = {
  name: '', year: '', make: '', model: '', color: '', licensePlate: '', initialMileage: '',
  vehicleType: '', engineType: '', oilType: '', tireSize: '', trimLevel: '',
}

interface LookupCandidate {
  id: string
  label: string
  trimLevel: string | null
  vehicleType: string | null
  engineType: string | null
  tireSize: string | null
  oilType: string | null
  oilFilterHint: string | null
}

function parseFilters(json: string | null): OilFilter[] {
  if (!json) return []
  try { return JSON.parse(json) } catch { return [] }
}

export default function GaragePage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [loading, setLoading]   = useState(true)
  const [showAdd, setShowAdd]   = useState(false)
  const [addForm, setAddForm]   = useState(emptyForm)
  const [addFilters, setAddFilters] = useState<OilFilter[]>([])
  const [adding, setAdding]     = useState(false)
  const [addError, setAddError] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  const [editId, setEditId]     = useState<number | null>(null)
  const [editForm, setEditForm] = useState(emptyForm)
  const [editFilters, setEditFilters] = useState<OilFilter[]>([])
  const [saving, setSaving]     = useState(false)
  const [editError, setEditError] = useState('')
  const [editLookingUp, setEditLookingUp] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null)
  const [lookupCandidates, setLookupCandidates] = useState<LookupCandidate[]>([])
  const [lookupTarget, setLookupTarget] = useState<'add' | 'edit' | null>(null)
  const [revealedPlates, setRevealedPlates] = useState<Record<number, string>>({})
  const [revealingId, setRevealingId] = useState<number | null>(null)

  async function revealPlate(id: number) {
    if (revealedPlates[id]) { setRevealedPlates(p => { const n = { ...p }; delete n[id]; return n }); return }
    setRevealingId(id)
    try {
      const res = await fetch(`/api/vehicles/${id}/license-plate`)
      const { plate } = await res.json()
      if (plate) setRevealedPlates(p => ({ ...p, [id]: plate }))
    } finally {
      setRevealingId(null)
    }
  }

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  useEffect(() => { fetchVehicles() }, [])
  useEffect(() => {
    if (typeof window === 'undefined') return
    const isNew = new URLSearchParams(window.location.search).get('new') === '1'
    if (isNew) setShowAdd(true)
  }, [])

  async function fetchVehicles() {
    setLoading(true)
    try {
      const res = await fetch('/api/vehicles')
      setVehicles(await res.json())
    } finally {
      setLoading(false)
    }
  }

  async function lookupSpecs(
    form: typeof emptyForm,
    setForm: (f: typeof emptyForm) => void,
    _setFilters: (f: OilFilter[]) => void,
    setWorking: (b: boolean) => void,
    target: 'add' | 'edit',
  ) {
    const { year, make, model } = form
    if (!year || !make || !model) return
    setWorking(true)
    try {
      const params = new URLSearchParams({ year, make, model })
      const res  = await fetch(`/api/vehicles/lookup?${params}`)
      const data = await res.json()
      if (data.needsSelection && Array.isArray(data.candidates) && data.candidates.length > 1) {
        setLookupCandidates(data.candidates)
        setLookupTarget(target)
        return
      }
      const result = data.result ?? data
      setForm({
        ...form,
        vehicleType: result.vehicleType ?? form.vehicleType,
        engineType:  result.engineType  ?? form.engineType,
        oilType:     result.oilType     ?? form.oilType,
        tireSize:    result.tireSize    ?? form.tireSize,
        trimLevel:   result.trimLevel   ?? form.trimLevel,
      })
    } finally {
      setWorking(false)
    }
  }

  async function chooseTrim(candidate: LookupCandidate) {
    const apply = (curr: typeof emptyForm) => ({
      ...curr,
      vehicleType: candidate.vehicleType ?? curr.vehicleType,
      engineType: candidate.engineType ?? curr.engineType,
      oilType: candidate.oilType ?? curr.oilType,
      tireSize: candidate.tireSize ?? curr.tireSize,
      trimLevel: candidate.trimLevel ?? curr.trimLevel,
    })
    if (lookupTarget === 'add') setAddForm(apply)
    if (lookupTarget === 'edit') setEditForm(apply)
    setLookupCandidates([])
    setLookupTarget(null)
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setAddError('')
    setAdding(true)
    try {
      const res = await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...addForm,
          year: addForm.year || null,
          oilFilters: addFilters.length ? JSON.stringify(addFilters) : null,
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error ?? 'Failed to add vehicle')
      }
      setAddForm(emptyForm)
      setAddFilters([])
      setShowAdd(false)
      await fetchVehicles()
    } catch (err: any) {
      setAddError(err.message ?? 'Failed to add vehicle')
    } finally {
      setAdding(false)
    }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault()
    if (editId == null) return
    setEditError('')
    setSaving(true)
    try {
      const res = await fetch(`/api/vehicles/${editId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editForm,
          year: editForm.year || null,
          oilFilters: editFilters.length ? JSON.stringify(editFilters) : null,
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error ?? 'Failed to save vehicle')
      }
      setEditId(null)
      await fetchVehicles()
    } catch (err: any) {
      setEditError(err.message ?? 'Failed to save vehicle')
    } finally {
      setSaving(false)
    }
  }

  async function setActive(id: number) {
    await fetch(`/api/vehicles/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: true }),
    })
    await fetchVehicles()
  }

  async function handleDelete(id: number) {
    await fetch(`/api/vehicles/${id}`, { method: 'DELETE' })
    setDeleteConfirm(null)
    await fetchVehicles()
  }

  if (status === 'loading' || loading) return <GarageSkeleton />

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">My Garage</p>
          <h1 className="font-display text-5xl tracking-wide text-white">VEHICLES</h1>
        </div>
        {!showAdd && vehicles.length > 0 && (
          <Button variant="primary" onClick={() => setShowAdd(true)} className="w-full sm:w-auto">
            + Add Vehicle
          </Button>
        )}
      </div>

      {/* Add form */}
      {showAdd && (
        <Panel className="relative overflow-hidden border-red-900/50 p-5 sm:p-6">
          <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-red-600/50 to-transparent" />
          <form onSubmit={handleAdd} className="space-y-4">
            <p className={cn(labelCls, 'text-red-400')}>New Vehicle</p>
            <VehicleFormFields idPrefix="add" form={addForm} setForm={setAddForm} filters={addFilters} setFilters={setAddFilters} />
            <LookupButton
              disabled={!addForm.year || !addForm.make || !addForm.model}
              loading={lookingUp}
              onClick={() => lookupSpecs(addForm, setAddForm, setAddFilters, setLookingUp, 'add')}
            />
            {addError && <p role="alert" className="text-sm text-red-400">{addError}</p>}
            <div className="flex gap-3 pt-1">
              <Button type="submit" variant="primary" disabled={adding} className="flex-1">
                {adding ? 'Adding…' : 'Add Vehicle'}
              </Button>
              <Button onClick={() => { setShowAdd(false); setAddForm(emptyForm); setAddFilters([]) }}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {vehicles.length === 0 && !showAdd && (
        <EmptyState
          title="No vehicles yet"
          body="Add your first vehicle to start tracking fuel economy and service."
          action={<Button variant="primary" onClick={() => setShowAdd(true)}>+ Add Vehicle</Button>}
        />
      )}

      <ul className="space-y-3">
        {vehicles.map(v => (
          <li key={v.id}>
            <Panel className="p-5">
              {editId === v.id ? (
                <form onSubmit={handleEdit} className="space-y-4">
                  <p className={labelCls}>Edit {v.name}</p>
                  <VehicleFormFields idPrefix={`edit-${v.id}`} form={editForm} setForm={setEditForm} filters={editFilters} setFilters={setEditFilters} />
                  <LookupButton
                    disabled={!editForm.year || !editForm.make || !editForm.model}
                    loading={editLookingUp}
                    onClick={() => lookupSpecs(editForm, setEditForm, setEditFilters, setEditLookingUp, 'edit')}
                  />
                  {editError && <p role="alert" className="text-sm text-red-400">{editError}</p>}
                  <div className="flex gap-3">
                    <Button type="submit" variant="primary" disabled={saving} className="flex-1">
                      {saving ? 'Saving…' : 'Save'}
                    </Button>
                    <Button onClick={() => setEditId(null)}>Cancel</Button>
                  </div>
                </form>
              ) : deleteConfirm === v.id ? (
                <div role="alertdialog" aria-labelledby={`del-${v.id}`} className="space-y-4">
                  <p id={`del-${v.id}`} className="text-white">
                    Delete <strong>{v.name}</strong>
                    {v.fillupCount > 0 && <> and its {v.fillupCount} fill-up{v.fillupCount !== 1 ? 's' : ''}</>}?
                  </p>
                  <p className="text-sm text-gray-400">Service records are deleted too. This can&apos;t be undone.</p>
                  <div className="flex gap-3">
                    <Button variant="destructive" className="flex-1" onClick={() => handleDelete(v.id)}>Delete Vehicle</Button>
                    <Button onClick={() => setDeleteConfirm(null)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <Link href={`/garage/${v.id}`} className="group min-w-0 flex-1 block">
                    <div className="flex flex-wrap items-center gap-2 mb-0.5">
                      <span className="font-display text-2xl tracking-wide text-white group-hover:text-red-400 transition-colors">
                        {v.name}
                      </span>
                      {v.isActive && (
                        <span className="font-condensed text-[11px] tracking-[0.1em] uppercase bg-emerald-900/30 text-emerald-300 border border-emerald-900/60 rounded-full px-2 py-0.5">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="font-condensed text-sm text-gray-300 tracking-wide">
                      {[v.year, v.make, v.model, v.trimLevel, v.color].filter(Boolean).join(' · ')}
                    </div>

                    {(v.vehicleType || v.engineType || v.oilType || v.tireSize) && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {v.vehicleType && <SpecChip label={v.vehicleType} />}
                        {v.engineType  && <SpecChip label={v.engineType} />}
                        {v.oilType     && <SpecChip label={v.oilType} color="amber" />}
                        {v.tireSize    && <SpecChip label={v.tireSize} />}
                      </div>
                    )}

                    {v.oilFilters && parseFilters(v.oilFilters).length > 0 && (
                      <div className="mt-2 font-condensed text-sm text-gray-400">
                        Oil filter: {parseFilters(v.oilFilters).map(f => `${f.brand} ${f.number}`).join(' · ')}
                      </div>
                    )}

                    <div className="font-condensed text-sm text-gray-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      <span>{v.fillupCount} fill-up{v.fillupCount !== 1 ? 's' : ''}</span>
                      {v.initialMileage != null && <span>Odometer at purchase: {v.initialMileage.toLocaleString()} mi</span>}
                    </div>
                  </Link>

                  <VehicleMenu
                    name={v.name}
                    isActive={v.isActive}
                    onSetActive={() => setActive(v.id)}
                    onEdit={() => {
                      setEditId(v.id)
                      setEditError('')
                      setEditForm({
                        name: v.name, year: v.year?.toString() ?? '', make: v.make ?? '',
                        model: v.model ?? '', color: v.color ?? '', licensePlate: '',
                        initialMileage: v.initialMileage?.toString() ?? '',
                        vehicleType: v.vehicleType ?? '', engineType: v.engineType ?? '',
                        oilType: v.oilType ?? '', tireSize: v.tireSize ?? '', trimLevel: v.trimLevel ?? '',
                      })
                      setEditFilters(parseFilters(v.oilFilters))
                    }}
                    onDelete={() => setDeleteConfirm(v.id)}
                  />
                </div>
              )}

              {/* License plate lives outside the card link so revealing it doesn't navigate */}
              {editId !== v.id && deleteConfirm !== v.id && v.licensePlate && (
                <div className="mt-2 flex items-center gap-1 font-condensed text-sm text-gray-400">
                  <span>Plate</span>
                  {revealedPlates[v.id]
                    ? <span className="text-gray-200">{revealedPlates[v.id]}</span>
                    : <span aria-hidden="true">••• ••••</span>}
                  <button
                    onClick={() => revealPlate(v.id)}
                    disabled={revealingId === v.id}
                    className="w-11 h-11 -my-3 inline-flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                    aria-label={revealedPlates[v.id] ? 'Hide license plate' : 'Show license plate'}
                  >
                    {revealingId === v.id ? '…' : <EyeIcon open={!!revealedPlates[v.id]} />}
                  </button>
                </div>
              )}
            </Panel>
          </li>
        ))}
      </ul>

      {/* Trim picker: bottom sheet on phones, centered dialog on larger screens */}
      {lookupCandidates.length > 1 && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => { setLookupCandidates([]); setLookupTarget(null) }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trim-title"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-xl bg-panel border border-line rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="trim-title" className="font-condensed text-base tracking-wider uppercase text-white">Which trim?</h2>
              <Button variant="ghost" size="sm" onClick={() => { setLookupCandidates([]); setLookupTarget(null) }}>
                Cancel
              </Button>
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-auto">
              {lookupCandidates.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => chooseTrim(c)}
                  className="w-full min-h-[44px] text-left rounded-xl border border-line hover:border-gray-500 p-3 transition-colors"
                >
                  <div className="font-condensed text-sm tracking-wide uppercase text-white">{c.label}</div>
                  <div className="font-condensed text-xs tracking-wide text-gray-400 mt-1">
                    {[c.engineType, c.tireSize, c.oilType].filter(Boolean).join(' · ') || 'Limited detail'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function GarageSkeleton() {
  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading vehicles">
      <div className="h-16 w-48 rounded-xl bg-panel" />
      {[0, 1].map(i => <div key={i} className="h-36 rounded-2xl bg-panel border border-line" />)}
    </div>
  )
}

function VehicleMenu({ name, isActive, onSetActive, onEdit, onDelete }: {
  name: string; isActive: boolean; onSetActive: () => void; onEdit: () => void; onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const run = (fn: () => void) => () => { setOpen(false); fn() }
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="w-11 h-11 -mr-2 -mt-2 inline-flex items-center justify-center rounded-xl text-gray-400 hover:text-white hover:bg-white/5 transition-colors text-xl leading-none"
      >
        ⋯
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-10 z-40 w-44 origin-top-right rounded-xl border border-line bg-panel/95 backdrop-blur-xl shadow-2xl py-1">
            {!isActive && <MenuItem onClick={run(onSetActive)}>Set as active</MenuItem>}
            <MenuItem onClick={run(onEdit)}>Edit</MenuItem>
            <MenuItem onClick={run(onDelete)} destructive>Delete…</MenuItem>
          </div>
        </>
      )}
    </div>
  )
}

function MenuItem({ children, onClick, destructive }: { children: React.ReactNode; onClick: () => void; destructive?: boolean }) {
  return (
    <button
      role="menuitem"
      type="button"
      onClick={onClick}
      className={cn(
        'w-full min-h-[44px] px-4 text-left font-condensed text-sm tracking-wide uppercase transition-colors hover:bg-white/5',
        destructive ? 'text-red-400' : 'text-gray-200',
      )}
    >
      {children}
    </button>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  if (!open) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.5 17.5 0 0 1-4.1 4.9" />
      <path d="M6.1 6.1A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.9 10.9 0 0 0 2.1-.1" />
    </svg>
  )
}

function SpecChip({ label, color = 'default' }: { label: string; color?: 'default' | 'amber' }) {
  const cls = color === 'amber'
    ? 'bg-amber-900/20 border-amber-900/40 text-amber-300'
    : 'bg-ink border-line text-gray-300'
  return (
    <span className={`font-condensed text-xs tracking-[0.08em] uppercase border rounded-md px-2 py-0.5 ${cls}`}>
      {label}
    </span>
  )
}

function LookupButton({ disabled, loading, onClick }: { disabled: boolean; loading: boolean; onClick: () => void }) {
  return (
    <div className="space-y-1">
      <Button size="md" disabled={disabled || loading} onClick={onClick} className="w-full border-dashed">
        {loading ? 'Looking up specs…' : 'Fill In Specs Automatically'}
      </Button>
      {disabled && !loading && (
        <p className="text-xs text-gray-400 text-center">Enter year, make and model to look up specs.</p>
      )}
    </div>
  )
}

function OilFilterList({ idPrefix, filters, setFilters }: { idPrefix: string; filters: OilFilter[]; setFilters: (f: OilFilter[]) => void }) {
  function update(i: number, field: keyof OilFilter, val: string) {
    const next = filters.map((f, idx) => idx === i ? { ...f, [field]: val } : f)
    setFilters(next)
  }
  function remove(i: number) { setFilters(filters.filter((_, idx) => idx !== i)) }
  function add() { setFilters([...filters, { brand: '', number: '' }]) }

  return (
    <fieldset className="space-y-2">
      <legend className={cn(labelCls, 'mb-1.5')}>Oil Filters</legend>
      {filters.map((f, i) => (
        <div key={i} className="flex gap-2 items-center">
          <input
            aria-label={`Filter ${i + 1} brand`}
            id={`${idPrefix}-filter-${i}`}
            value={f.brand}
            onChange={e => update(i, 'brand', e.target.value)}
            placeholder="Brand (Fram)"
            className={cn(inputCls, 'flex-1 min-w-0')}
          />
          <input
            aria-label={`Filter ${i + 1} part number`}
            value={f.number}
            onChange={e => update(i, 'number', e.target.value)}
            placeholder="Part # (PH3614)"
            className={cn(inputCls, 'flex-1 min-w-0')}
          />
          <button
            type="button"
            onClick={() => remove(i)}
            aria-label={`Remove filter ${i + 1}`}
            className="w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-xl text-gray-400 hover:text-red-400 transition-colors text-xl leading-none"
          >
            ×
          </button>
        </div>
      ))}
      <Button variant="ghost" size="sm" onClick={add} className="px-0">+ Add Filter</Button>
    </fieldset>
  )
}

function VehicleFormFields({ idPrefix, form, setForm, filters, setFilters }: {
  idPrefix: string
  form: typeof emptyForm
  setForm: React.Dispatch<React.SetStateAction<typeof emptyForm>>
  filters: OilFilter[]
  setFilters: (f: OilFilter[]) => void
}) {
  const set = (field: keyof typeof emptyForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [field]: e.target.value }))
  const id = (k: string) => `${idPrefix}-${k}`

  const text = (key: keyof typeof emptyForm, label: string, placeholder: string, extra?: Partial<React.InputHTMLAttributes<HTMLInputElement>>, cls?: string) => (
    <Field label={label} htmlFor={id(key)} className={cls}>
      <input id={id(key)} value={form[key]} onChange={set(key)} placeholder={placeholder} className={inputCls} {...extra} />
    </Field>
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {text('name', 'Name', 'Suzuki Equator', { required: true }, 'col-span-2')}
        {text('year', 'Year', '2012', { type: 'number', inputMode: 'numeric' })}
        {text('color', 'Color', 'Silver')}
        {text('make', 'Make', 'Suzuki')}
        {text('model', 'Model', 'Equator')}
        {text('trimLevel', 'Trim', 'Premium')}
        {text('licensePlate', 'License Plate', 'ABC-1234', { autoCapitalize: 'characters' })}
        {text('initialMileage', 'Odometer at Purchase', '35', { type: 'number', inputMode: 'numeric' }, 'col-span-2')}
      </div>

      <fieldset className="border-t border-line pt-4">
        <legend className={cn(labelCls, 'pt-4 -mt-4 mb-3')}>Vehicle Specs</legend>
        <div className="grid grid-cols-2 gap-3">
          {text('vehicleType', 'Type', 'Truck')}
          {text('engineType', 'Engine', '4.0L V6')}
          {text('oilType', 'Oil', '5W-30')}
          {text('tireSize', 'Tire Size', '265/70R16')}
        </div>
      </fieldset>

      <OilFilterList idPrefix={idPrefix} filters={filters} setFilters={setFilters} />
    </div>
  )
}
