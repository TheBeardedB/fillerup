import { useEffect, useState } from 'react'
import { Button, inputCls, labelCls } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { GarageAccessLevel as Level } from '@/db/schema'
import type { AccessEntry } from '@/lib/garage/sharing'

interface AccessView {
  access: AccessEntry[]
  grantable: { id: number; label: string }[]
}

const NETWORK_ERROR = 'Could not reach the server. Check your connection and try again.'
const LEVEL_NAMES: Record<Level, string> = { view: 'View', log: 'Log', manage: 'Manage' }

async function errorFrom(res: Response): Promise<string> {
  const body = await res.json().catch(() => null)
  return body?.error ?? 'Something went wrong. Try again.'
}

/**
 * Who can use a garage, and at what level. The owner can set any level; a manager can set View or Log
 * and sees managers read-only. Calls onChange after a change so the page can refresh its counts.
 */
export function AccessPanel({ garageId, isOwner, onChange }: { garageId: number; isOwner: boolean; onChange: () => void }) {
  const [view, setView] = useState<AccessView | null>(null)
  const [personId, setPersonId] = useState('')
  const [level, setLevel] = useState<Level>('view')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const levels: Level[] = isOwner ? ['view', 'log', 'manage'] : ['view', 'log']

  async function load() {
    try {
      const res = await fetch(`/api/garages/${garageId}/access`)
      if (res.ok) setView(await res.json())
      else setError(`Could not load who has access. ${await errorFrom(res)}`)
    } catch {
      setError(NETWORK_ERROR)
    }
  }

  // load reads only garageId, so it is the one dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [garageId])

  async function run(request: () => Promise<Response>, after?: () => void) {
    setBusy(true)
    setError('')
    try {
      const res = await request()
      if (!res.ok) { setError(await errorFrom(res)); return }
      after?.()
      await load()
      onChange()
    } catch {
      setError(NETWORK_ERROR)
    } finally {
      setBusy(false)
    }
  }

  const json = (method: string, body: unknown) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const add = () => run(() => fetch(`/api/garages/${garageId}/access`, json('POST', { userId: Number(personId), level })), () => setPersonId(''))
  const change = (userId: number, next: Level) => run(() => fetch(`/api/garages/${garageId}/access/${userId}`, json('PATCH', { level: next })))
  const remove = (userId: number) => run(() => fetch(`/api/garages/${garageId}/access/${userId}`, { method: 'DELETE' }))

  return (
    <div className="space-y-3 rounded-xl border border-line bg-ink/40 p-4">
      <h3 className={labelCls}>Who has access</h3>
      {view && view.access.length === 0 && <p className="text-sm text-gray-400">Only you can see this garage.</p>}
      {view && view.access.length > 0 && (
        <ul className="divide-y divide-line">
          {view.access.map(a => {
            const locked = a.level === 'manage' && !isOwner
            return (
              <li key={a.userId} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate text-white">
                  {a.label}
                  {a.disabled && <span className="ml-2 font-condensed text-[11px] tracking-wider uppercase text-gray-500">Disabled</span>}
                </span>
                {locked ? (
                  <span className="font-condensed text-xs tracking-wider uppercase text-gray-400">Manage</span>
                ) : (
                  <>
                    <label htmlFor={`level-${garageId}-${a.userId}`} className="sr-only">Access level for {a.label}</label>
                    <select
                      id={`level-${garageId}-${a.userId}`}
                      className={cn(inputCls, 'w-auto min-h-[36px] py-1 text-sm')}
                      value={a.level}
                      disabled={busy}
                      onChange={e => change(a.userId, e.target.value as Level)}
                    >
                      {levels.map(l => <option key={l} value={l}>{LEVEL_NAMES[l]}</option>)}
                    </select>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => remove(a.userId)} aria-label={`Remove ${a.label}`}>
                      Remove
                    </Button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {view && view.grantable.length > 0 && (
        <form className="flex flex-col sm:flex-row gap-2" onSubmit={e => { e.preventDefault(); if (personId) add() }}>
          <label htmlFor={`grant-${garageId}`} className="sr-only">Person to add</label>
          <select id={`grant-${garageId}`} className={cn(inputCls, 'flex-1')} value={personId} onChange={e => setPersonId(e.target.value)}>
            <option value="">Add someone…</option>
            {view.grantable.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
          <label htmlFor={`grant-level-${garageId}`} className="sr-only">Their access level</label>
          <select id={`grant-level-${garageId}`} className={cn(inputCls, 'sm:w-32')} value={level} onChange={e => setLevel(e.target.value as Level)}>
            {levels.map(l => <option key={l} value={l}>{LEVEL_NAMES[l]}</option>)}
          </select>
          <Button type="submit" variant="primary" disabled={busy || !personId}>Add</Button>
        </form>
      )}

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </div>
  )
}
