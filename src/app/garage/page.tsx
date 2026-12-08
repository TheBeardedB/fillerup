'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button, EmptyState, Field, Panel, inputCls, labelCls } from '@/components/ui'
import { AccessPanel } from '@/components/garage/AccessPanel'
import { ActiveCarCard, type ActiveCar } from '@/components/garage/ActiveCarCard'
import { CarDetails, LevelChip, parseFilters, type GarageCar } from '@/components/garage/CarDetails'
import { cn } from '@/lib/utils'

interface OilFilter { brand: string; number: string }

interface Overview {
  active: ActiveCar | null
  own: { garageId: number; accessCount: number; cars: GarageCar[] }
  shared: { garageId: number; ownerLabel: string; level: GarageCar['level']; cars: GarageCar[] }[]
}

const canManage = (level: GarageCar['level']) => level === 'own' || level === 'manage'
const canLog = (level: GarageCar['level']) => level !== 'view'
const NETWORK_ERROR = 'Could not reach the server. Check your connection and try again.'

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

export default function GaragePage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [overview, setOverview] = useState<Overview | null>(null)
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
  const [addGarageId, setAddGarageId] = useState<number | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [openGarages, setOpenGarages] = useState<Set<number>>(new Set())
  const [accessFor, setAccessFor] = useState<number | null>(null)
  const [leaveConfirm, setLeaveConfirm] = useState<number | null>(null)
  const [pageError, setPageError] = useState('')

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
    try {
      const res = await fetch('/api/garages')
      if (res.ok) setOverview(await res.json())
      else setPageError('Could not load your garages. Reload the page to try again.')
    } catch {
      setPageError(NETWORK_ERROR)
    } finally {
      setLoading(false)
    }
  }

  // Runs an action that changes the garage, shows its error if it fails, and reloads the page data.
  async function act(request: () => Promise<Response>, fallback: string): Promise<boolean> {
    setPageError('')
    try {
      const res = await request()
      if (!res.ok) setPageError((await res.json().catch(() => null))?.error ?? fallback)
      await fetchVehicles()
      return res.ok
    } catch {
      setPageError(NETWORK_ERROR)
      return false
    }
  }

  function openAdd(garageId: number | null) {
    setAddGarageId(garageId)
    setShowAdd(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function toggleGarage(garageId: number) {
    setOpenGarages(open => {
      const next = new Set(open)
      if (next.has(garageId)) next.delete(garageId)
      else next.add(garageId)
      return next
    })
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
          ...(addGarageId != null && { garageId: addGarageId }),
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

  const setActive = (id: number) => act(() => fetch(`/api/vehicles/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isActive: true }),
  }), 'Could not set this vehicle as active.')

  async function handleDelete(id: number) {
    setDeleteConfirm(null)
    await act(() => fetch(`/api/vehicles/${id}`, { method: 'DELETE' }), 'Could not delete this vehicle.')
  }

  async function leaveGarage(garageId: number) {
    setLeaveConfirm(null)
    await act(() => fetch(`/api/garages/${garageId}/leave`, { method: 'POST' }), 'Could not leave this garage.')
  }

  function startEdit(v: GarageCar) {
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
  }

  // One car as a compact row that opens in place to its details and the actions the user's level allows.
  function renderCar(v: GarageCar) {
    const isActive = overview?.active?.id === v.id
    const expanded = expandedId === v.id
    return (
      <div>
        <button
          type="button"
          className="w-full min-h-[52px] flex items-center justify-between gap-3 text-left"
          aria-expanded={expanded}
          onClick={() => setExpandedId(expanded ? null : v.id)}
        >
          <span className="font-display text-xl tracking-wide text-white truncate">{v.name}</span>
          {isActive ? (
            <span className="font-condensed text-[11px] tracking-[0.1em] uppercase bg-emerald-900/30 text-emerald-300 border border-emerald-900/60 rounded-full px-2 py-0.5">
              Active
            </span>
          ) : (
            <span className="font-condensed text-sm text-gray-400">{v.fillupCount} fill-up{v.fillupCount !== 1 ? 's' : ''} ›</span>
          )}
        </button>
        {expanded && (
          <div className="pb-4 space-y-3">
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
              <>
                <CarDetails car={v} />
                <div className="flex flex-wrap gap-2">
                  {canLog(v.level) && !isActive && <Button size="sm" variant="primary" onClick={() => setActive(v.id)}>Set as active</Button>}
                  <Link href={`/garage/${v.id}`} className={cn('inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border border-line',
                    'font-condensed text-xs tracking-wider uppercase text-gray-300 hover:text-white hover:border-gray-500')}>
                    Full details
                  </Link>
                  {canManage(v.level) && <Button size="sm" onClick={() => startEdit(v)}>Edit</Button>}
                  {canManage(v.level) && <Button size="sm" variant="destructive" onClick={() => setDeleteConfirm(v.id)}>Delete</Button>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  if (status === 'loading' || loading) return <GarageSkeleton />

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">My Garage</p>
          <h1 className="font-display text-5xl tracking-wide text-white">VEHICLES</h1>
        </div>
        {!showAdd && overview && overview.own.cars.length > 0 && (
          <Button variant="primary" onClick={() => openAdd(null)} className="w-full sm:w-auto">
            + Add Vehicle
          </Button>
        )}
      </div>

      {/* Add form */}
      {showAdd && (
        <Panel className="relative overflow-hidden border-red-900/50 p-5 sm:p-6">
          <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-red-600/50 to-transparent" />
          <form onSubmit={handleAdd} className="space-y-4">
            <p className={cn(labelCls, 'text-red-400')}>
              New vehicle{addGarageId != null && overview && ` in ${overview.shared.find(g => g.garageId === addGarageId)?.ownerLabel}'s garage`}
            </p>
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
              <Button onClick={() => { setShowAdd(false); setAddGarageId(null); setAddForm(emptyForm); setAddFilters([]) }}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {pageError && <p role="alert" className="text-sm text-red-400">{pageError}</p>}

      {overview?.active && <ActiveCarCard car={overview.active} />}

      {overview && overview.own.cars.length === 0 && overview.shared.length === 0 && !showAdd && (
        <EmptyState
          title="No vehicles yet"
          body="Add your first vehicle to start tracking fuel economy and service."
          action={<Button variant="primary" onClick={() => openAdd(null)}>+ Add Vehicle</Button>}
        />
      )}

      {overview && (overview.own.cars.length > 0 || overview.shared.length > 0) && (
        <section aria-labelledby="my-garage" className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 id="my-garage" className={labelCls}>
              My garage · {overview.own.cars.length} car{overview.own.cars.length === 1 ? '' : 's'}
            </h2>
            <Button size="sm" aria-expanded={accessFor === overview.own.garageId}
              onClick={() => setAccessFor(a => a === overview.own.garageId ? null : overview.own.garageId)}>
              Access · {overview.own.accessCount}
            </Button>
          </div>
          {accessFor === overview.own.garageId && <AccessPanel garageId={overview.own.garageId} isOwner onChange={fetchVehicles} />}
          <Panel className="px-4 py-1">
            <ul className="divide-y divide-line">
              {overview.own.cars.map(car => <li key={car.id}>{renderCar(car)}</li>)}
            </ul>
            <div className="py-3">
              <Button className="w-full" onClick={() => openAdd(null)}>+ Add vehicle</Button>
            </div>
          </Panel>
        </section>
      )}

      {overview && overview.shared.length > 0 && (
        <section aria-labelledby="shared-garages" className="space-y-2">
          <h2 id="shared-garages" className={labelCls}>Shared with me</h2>
          <ul className="space-y-2">
            {overview.shared.map(g => {
              const open = openGarages.has(g.garageId)
              return (
                <li key={g.garageId}>
                  <Panel className="px-4 py-1">
                    <button
                      type="button"
                      className="w-full min-h-[52px] flex items-center justify-between gap-3 text-left"
                      aria-expanded={open}
                      onClick={() => toggleGarage(g.garageId)}
                    >
                      <span className="min-w-0 truncate">
                        <span className="text-white">{g.ownerLabel}&apos;s garage</span>
                        <span className="text-sm text-gray-400"> · {g.cars.length} car{g.cars.length === 1 ? '' : 's'}</span>
                      </span>
                      <LevelChip level={g.level} />
                    </button>
                    {open && (
                      <div className="pb-3 space-y-3">
                        {canManage(g.level) && (
                          <div className="flex gap-2">
                            <Button size="sm" aria-expanded={accessFor === g.garageId}
                              onClick={() => setAccessFor(a => a === g.garageId ? null : g.garageId)}>Access</Button>
                            <Button size="sm" onClick={() => openAdd(g.garageId)}>+ Add vehicle</Button>
                          </div>
                        )}
                        {accessFor === g.garageId && <AccessPanel garageId={g.garageId} isOwner={false} onChange={fetchVehicles} />}
                        {g.cars.length > 0 && (
                          <ul className="divide-y divide-line border-t border-line">
                            {g.cars.map(car => <li key={car.id}>{renderCar(car)}</li>)}
                          </ul>
                        )}
                        {leaveConfirm === g.garageId ? (
                          <div role="alertdialog" aria-labelledby={`leave-${g.garageId}`} className="space-y-3 rounded-xl border border-red-900/60 p-3">
                            <p id={`leave-${g.garageId}`} className="text-sm text-white">
                              Leave {g.ownerLabel}&apos;s garage? You lose access to its cars. Entries you added stay in the garage.
                            </p>
                            <div className="flex gap-2">
                              <Button variant="destructive" size="sm" onClick={() => leaveGarage(g.garageId)}>Leave garage</Button>
                              <Button size="sm" onClick={() => setLeaveConfirm(null)}>Cancel</Button>
                            </div>
                          </div>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => setLeaveConfirm(g.garageId)}>Leave garage</Button>
                        )}
                      </div>
                    )}
                  </Panel>
                </li>
              )
            })}
          </ul>
        </section>
      )}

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
