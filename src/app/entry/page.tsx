'use client'
import { useState, useEffect } from 'react'
import { loggableCars, pickerLabel, type AccessLevel } from '@/lib/garage/levels'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { calcDerived, fmt, fmtCurrency } from '@/lib/utils'
import { Button, Chip, Field, Panel, dateInputCls, inputCls as baseInputCls } from '@/components/ui'
import { cn } from '@/lib/utils'

interface Vehicle { id: number; name: string; isActive: boolean; level: AccessLevel; ownerLabel: string }

export default function EntryPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const today = format(new Date(), 'yyyy-MM-dd')

  const [vehicles, setVehicles]     = useState<Vehicle[]>([])
  const [vehicleId, setVehicleId]   = useState<number | null>(null)
  const [form, setForm]             = useState({ date: today, odometer: '', cost: '', gallons: '' })
  const [prevOdo, setPrevOdo]       = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess]       = useState(false)
  const [error, setError]           = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  useEffect(() => {
    fetch('/api/vehicles')
      .then(r => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((all: Vehicle[]) => {
        const vs = loggableCars(all)
        setVehicles(vs)
        const active = vs.find(v => v.isActive) ?? vs[0]
        if (active) setVehicleId(active.id)
      })
      .catch(() => setError('Could not load your cars. Reload the page to try again.'))
  }, [])

  useEffect(() => {
    const url = vehicleId != null
      ? `/api/fillups?latest=1&vehicleId=${vehicleId}`
      : '/api/fillups?latest=1'
    fetch(url)
      .then(r => r.json())
      .then(d => setPrevOdo(d.odometer ? Number(d.odometer) : null))
      .catch(() => {})
  }, [vehicleId])

  const odo  = Number(form.odometer)
  const cost = Number(form.cost)
  const gal  = Number(form.gallons)
  const derived = calcDerived(prevOdo, odo, cost, gal)
  const showPreview = odo > 0 && cost > 0 && gal > 0

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/fillups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, vehicleId }),
      })
      if (!res.ok) {
        const j = await res.json()
        throw new Error(j.error ?? 'Failed to save')
      }
      setSuccess(true)
      setForm({ date: today, odometer: '', cost: '', gallons: '' })
      router.replace(`/?updated=${Date.now()}`)
      router.refresh()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'loading') return <div className="max-w-md mx-auto h-[28rem] rounded-2xl bg-panel animate-pulse motion-reduce:animate-none" aria-busy="true" />

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div>
        <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">New Entry</p>
        <h1 className="font-display text-5xl tracking-wide text-white">LOG FILL-UP</h1>
      </div>

      <Panel className="relative overflow-hidden p-5 sm:p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-red-600/50 to-transparent" />

        {vehicles.length > 1 && (
          <div className="space-y-1.5">
            <p id="vehicle-label" className="font-condensed text-xs tracking-[0.12em] uppercase text-gray-400">Vehicle</p>
            <div role="radiogroup" aria-labelledby="vehicle-label" className="flex flex-wrap gap-2">
              {vehicles.map(v => (
                <Chip key={v.id} role="radio" selected={vehicleId === v.id} onClick={() => setVehicleId(v.id)}>
                  {pickerLabel(v)}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <Field label="Date" htmlFor="fill-date">
          <input
            id="fill-date"
            type="date"
            value={form.date}
            onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
            className={cn(inputCls, dateInputCls)}
            required
          />
        </Field>

        <Field label="Odometer (mi)" htmlFor="fill-odo">
          <input
            id="fill-odo"
            type="number"
            inputMode="numeric"
            enterKeyHint="next"
            autoFocus
            value={form.odometer}
            onChange={e => setForm(f => ({ ...f, odometer: e.target.value }))}
            placeholder={prevOdo ? `Last: ${prevOdo.toLocaleString()}` : '129727'}
            className={inputCls}
            required
          />
        </Field>

        <Field label="Total Cost ($)" htmlFor="fill-cost">
          <input
            id="fill-cost"
            enterKeyHint="next"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={form.cost}
            onChange={e => setForm(f => ({ ...f, cost: e.target.value }))}
            placeholder="51.60"
            className={inputCls}
            required
          />
        </Field>

        <Field label="Gallons" htmlFor="fill-gal">
          <input
            id="fill-gal"
            enterKeyHint="done"
            type="number"
            inputMode="decimal"
            step="0.001"
            value={form.gallons}
            onChange={e => setForm(f => ({ ...f, gallons: e.target.value }))}
            placeholder="14.538"
            className={inputCls}
            required
          />
        </Field>

        {/* Live derived preview */}
        {showPreview && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            <PreviewStat label="$/Gal" value={fmtCurrency(derived.dolPerGallon)} />
            <PreviewStat label="Miles" value={fmt(derived.milesTravelled, 0)} />
            <PreviewStat label="MPG"   value={fmt(derived.milesPerGallon)} highlight={
              derived.milesPerGallon != null && derived.milesPerGallon > 18
            } />
          </div>
        )}

        {error   && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {success && <p role="status" className="font-condensed text-sm text-emerald-400 tracking-wider uppercase">Saved</p>}

        <Button type="submit" variant="primary" size="lg" disabled={submitting || vehicleId == null} className="w-full">
          {submitting ? 'Saving…' : 'Save Fill-Up'}
        </Button>
      </form>
      </Panel>
    </div>
  )
}

const inputCls = cn(baseInputCls, 'text-lg py-3')

function PreviewStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="bg-ink border border-line rounded-xl p-3 text-center">
      <div className="font-condensed text-xs tracking-[0.12em] uppercase text-gray-400">{label}</div>
      <div className={`font-display text-2xl mt-0.5 tracking-wide ${highlight ? 'text-green-400' : 'text-white'}`}>
        {value}
      </div>
    </div>
  )
}
