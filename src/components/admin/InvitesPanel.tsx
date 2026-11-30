'use client'
import { useCallback, useEffect, useState } from 'react'
import { Button, EmptyState, Field, Panel, inputCls, labelCls } from '@/components/ui'
import { cn } from '@/lib/utils'
import { api, fmtDate } from './format'

type Invite = {
  id: number; note: string | null; userId: number | null; userName: string | null
  createdAt: string; expiresAt: string; usedAt: string | null; usedByName: string | null
  revokedAt: string | null; status: 'pending' | 'used' | 'expired' | 'revoked'
}
type UserOption = { id: number; name: string | null; email: string | null }

const STATUS_CLS: Record<Invite['status'], string> = {
  pending: 'text-emerald-400 border-emerald-900/60',
  used:    'text-gray-300 border-line',
  expired: 'text-gray-500 border-line',
  revoked: 'text-red-400 border-red-900/60',
}

export function InvitesPanel() {
  const [invites, setInvites] = useState<Invite[] | null>(null)
  const [users, setUsers] = useState<UserOption[]>([])
  const [note, setNote] = useState('')
  const [days, setDays] = useState('7')
  const [claimFor, setClaimFor] = useState('')
  const [created, setCreated] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revoking, setRevoking] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try { setInvites(await api<Invite[]>('/api/admin/invites')) } catch (e: any) { setError(e.message) }
  }, [])
  useEffect(() => {
    load()
    api<UserOption[]>('/api/admin/users').then(setUsers)
      .catch((e: Error) => setError(`Couldn't load users for claim invites: ${e.message}`))
  }, [load])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setCreated(null); setCopied(false)
    try {
      const { url } = await api<{ url: string }>('/api/admin/invites', {
        method: 'POST',
        body: JSON.stringify({ note: note || undefined, expiresInDays: days.trim() === '' ? undefined : Number(days), userId: claimFor ? Number(claimFor) : undefined }),
      })
      setCreated(url); setNote(''); setClaimFor('')
      await load()
    } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }

  async function revoke(id: number) {
    if (revoking != null) return
    setRevoking(id); setError('')
    try { await api(`/api/admin/invites/${id}`, { method: 'DELETE' }); await load() }
    catch (e: any) { setError(e.message) }
    finally { setRevoking(null) }
  }

  async function copy() {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created)
      setCopied(true)
    } catch {
      setError("Couldn't copy. Select the link and copy it manually.")
    }
  }

  return (
    <div className="space-y-6">
      <Panel className="p-5 sm:p-6">
        <form onSubmit={create} className="space-y-4">
          <Field label="Note (who it's for)" htmlFor="invite-note">
            <input id="invite-note" className={inputCls} value={note}
              placeholder="e.g. Sam's phone" onChange={e => setNote(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expires in (days)" htmlFor="invite-days">
              <input id="invite-days" type="number" inputMode="numeric" min={1} max={30} className={inputCls}
                value={days} placeholder="7" onChange={e => setDays(e.target.value)} />
            </Field>
            <Field label="Claim for user" htmlFor="invite-claim">
              <select id="invite-claim" className={inputCls} value={claimFor} onChange={e => setClaimFor(e.target.value)}>
                <option value="">New account</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name ?? u.email ?? `User ${u.id}`}</option>)}
              </select>
            </Field>
          </div>
          <p className="text-xs text-gray-400">
            A claim invite lets an existing user sign in with a new provider, for example if they lost access to the one they linked.
          </p>
          <Button type="submit" variant="primary" disabled={busy} className="w-full sm:w-auto">
            {busy ? 'Creating…' : 'Create invite'}
          </Button>
        </form>

        {created && (
          <div className="mt-5 space-y-2" aria-live="polite">
            <p className={labelCls}>Invite link (shown once)</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input readOnly value={created} className={cn(inputCls, 'font-mono text-sm')} onFocus={e => e.target.select()} />
              <Button onClick={copy} className="shrink-0">{copied ? 'Copied' : 'Copy'}</Button>
            </div>
            <p className="text-xs text-gray-400">Send it however you like. It works once.</p>
          </div>
        )}
      </Panel>

      {error && <p role="alert" className="text-sm text-red-300 bg-red-950/40 border border-red-900/60 rounded-xl p-3">{error}</p>}

      {invites === null ? null : invites.length === 0 ? (
        <EmptyState title="No invites yet" body="Create one above to let someone sign up." />
      ) : (
        <ul className="space-y-2">
          {invites.map(i => (
            <li key={i.id}>
              <Panel className="rounded-xl p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-white truncate">{i.note ?? 'Untitled invite'}</p>
                  <p className="text-xs text-gray-400">
                    {i.userId != null && <>Claim for {i.userName ?? `user ${i.userId}`} · </>}
                    {i.status === 'used' ? <>Used by {i.usedByName ?? 'someone'} on {fmtDate(i.usedAt)}</>
                      : i.status === 'revoked' ? <>Revoked {fmtDate(i.revokedAt)}</>
                      : <>Expires {fmtDate(i.expiresAt)}</>}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={cn('font-condensed text-[11px] tracking-wider uppercase border rounded-full px-2 py-0.5', STATUS_CLS[i.status])}>
                    {i.status}
                  </span>
                  {i.status === 'pending' && (
                    <Button size="sm" variant="destructive" disabled={revoking === i.id} onClick={() => revoke(i.id)} aria-label={`Revoke ${i.note ?? 'invite'}`}>
                      Revoke
                    </Button>
                  )}
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
