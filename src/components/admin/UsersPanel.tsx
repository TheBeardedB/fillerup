'use client'
import { useCallback, useEffect, useState } from 'react'
import { Button, Panel } from '@/components/ui'
import { api, fmtDate } from './format'

type User = {
  id: number; name: string | null; email: string | null; isAdmin: boolean; disabledAt: string | null
  createdAt: string; lastSignInAt: string | null; providers: string[]; vehicleCount: number
}

export function UsersPanel({ selfId }: { selfId: number }) {
  const [users, setUsers] = useState<User[] | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<number | null>(null)

  const load = useCallback(async () => {
    try { setUsers(await api<User[]>('/api/admin/users')) } catch (e: any) { setError(e.message) }
  }, [])
  useEffect(() => { load() }, [load])

  async function setDisabled(id: number, disabled: boolean) {
    if (pending != null) return
    setPending(id); setError('')
    try {
      await api(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify({ disabled }) })
      await load()
    } catch (e: any) { setError(e.message) } finally { setPending(null) }
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-300 bg-red-950/40 border border-red-900/60 rounded-xl p-3">{error}</p>}
      <ul className="space-y-2">
        {users?.map(u => (
          <li key={u.id}>
            <Panel className="rounded-xl p-4 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-white truncate">
                  {u.name?.trim() || u.email || `User ${u.id}`}
                  {u.isAdmin && <span className="ml-2 font-condensed text-[11px] tracking-wider uppercase text-red-400">Admin</span>}
                  {u.disabledAt && <span className="ml-2 font-condensed text-[11px] tracking-wider uppercase text-gray-500">Disabled</span>}
                </p>
                {u.email && u.name && <p className="text-xs text-gray-400 truncate">{u.email}</p>}
                <p className="text-xs text-gray-400">
                  {u.providers.length ? u.providers.join(', ') : 'No linked sign-in'} · {u.vehicleCount} vehicle{u.vehicleCount === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-gray-500">Joined {fmtDate(u.createdAt)} · Last sign-in {fmtDate(u.lastSignInAt)}</p>
              </div>
              {u.id !== selfId && (
                u.disabledAt
                  ? <Button size="sm" disabled={pending === u.id} onClick={() => setDisabled(u.id, false)}>Enable</Button>
                  : <Button size="sm" variant="destructive" disabled={pending === u.id} onClick={() => setDisabled(u.id, true)}>Disable</Button>
              )}
            </Panel>
          </li>
        ))}
      </ul>
    </div>
  )
}
