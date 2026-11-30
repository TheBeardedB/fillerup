'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { signIn, useSession } from 'next-auth/react'
import { Button, EmptyState, Panel, labelCls } from '@/components/ui'
import { ProviderIcon } from '@/components/ProviderButtons'
import { api, fmtDate } from '@/components/admin/format'
import { AUTH_ERROR_COPY, PROVIDERS, type ProviderId } from '@/lib/providers'
import { cn } from '@/lib/utils'
import { Avatar } from './Avatar'

type Account = { id: number; provider: string; email: string | null; image: string | null; createdAt: string; lastUsedAt: string | null }

const label = (provider: string) => PROVIDERS.find(p => p.id === provider)?.label ?? provider

export function AccountView({ name, accounts, avatarAccountId, providers, error, linked }: {
  name: string | null
  accounts: Account[]
  avatarAccountId: number | null
  providers: ProviderId[]
  error: string | null
  linked: boolean
}) {
  const router = useRouter()
  const { update } = useSession()
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState(error ? (AUTH_ERROR_COPY[error] ?? "That didn't work. Try again.") : '')

  const linkedProviders = new Set(accounts.map(a => a.provider))
  const linkable = providers.filter(p => !linkedProviders.has(p))
  const withPhotos = accounts.filter(a => a.image)

  async function run(key: string, fn: () => Promise<unknown>) {
    if (busy) return
    setBusy(key); setMessage('')
    try {
      await fn()
      await update()        // re-runs the jwt callback so the nav photo updates
      router.refresh()
    } catch (e: any) {
      setMessage(e.message)
    } finally {
      setBusy(null)
    }
  }

  async function link(provider: ProviderId) {
    if (busy) return
    setBusy(`link-${provider}`); setMessage('')
    try {
      await api('/api/account/link', { method: 'POST', body: JSON.stringify({ provider }) })
      await signIn(provider, { callbackUrl: '/account?linked=1' })
    } catch (e: any) {
      setMessage(e.message); setBusy(null)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">Account</p>
        <h1 className="font-display text-5xl tracking-wide text-white">{(name || 'Your account').toUpperCase()}</h1>
      </div>

      {linked && !message && (
        <p role="status" className="text-sm text-emerald-300 bg-emerald-950/40 border border-emerald-900/60 rounded-xl p-3">
          Sign-in added. You can now use either one.
        </p>
      )}
      {message && <p role="alert" className="text-sm text-red-300 bg-red-950/40 border border-red-900/60 rounded-xl p-3">{message}</p>}

      <section className="space-y-3" aria-labelledby="signins">
        <h2 id="signins" className={labelCls}>Sign-ins</h2>
        {accounts.length === 0 ? <EmptyState title="No sign-ins" /> : (
          <ul className="space-y-2">
            {accounts.map(a => (
              <li key={a.id}>
                <Panel className="rounded-xl p-4 flex items-center gap-3">
                  {a.image ? <Avatar src={a.image} size={36} /> : (
                    <span className="w-9 h-9 rounded-full bg-white/5 flex items-center justify-center text-gray-300"><ProviderIcon id={a.provider} /></span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-white flex items-center gap-2"><ProviderIcon id={a.provider} />{label(a.provider)}</p>
                    {a.email && <p className="text-xs text-gray-400 truncate">{a.email}</p>}
                    <p className="text-xs text-gray-500">Added {fmtDate(a.createdAt)} · Last used {fmtDate(a.lastUsedAt)}</p>
                  </div>
                  {accounts.length > 1 && (
                    <Button size="sm" variant="destructive" disabled={busy !== null}
                      aria-label={`Remove ${label(a.provider)} sign-in`}
                      onClick={() => run(`unlink-${a.id}`, () => api(`/api/account/accounts/${a.id}`, { method: 'DELETE' }))}>
                      Remove
                    </Button>
                  )}
                </Panel>
              </li>
            ))}
          </ul>
        )}
        {accounts.length === 1 && <p className="text-xs text-gray-500">Add another sign-in before you can remove this one.</p>}
      </section>

      {linkable.length > 0 && (
        <section className="space-y-3" aria-labelledby="add">
          <h2 id="add" className={labelCls}>Add a sign-in</h2>
          <div className="flex flex-col sm:flex-row gap-2">
            {linkable.map(p => (
              <Button key={p} disabled={busy !== null} onClick={() => link(p)}>
                <ProviderIcon id={p} /> Add {label(p)}
              </Button>
            ))}
          </div>
          <p className="text-xs text-gray-500">You&apos;ll sign in with that account once to connect it.</p>
        </section>
      )}

      {withPhotos.length > 1 && (
        <section className="space-y-3" aria-labelledby="photo">
          <h2 id="photo" className={labelCls}>Profile photo</h2>
          <div role="radiogroup" aria-labelledby="photo" className="flex flex-wrap gap-3">
            <PhotoChoice
              selected={avatarAccountId === null} disabled={busy !== null}
              onSelect={() => run('avatar', () => api('/api/account/avatar', { method: 'PATCH', body: JSON.stringify({ accountId: null }) }))}
              label="Automatic" hint="Latest sign-in"
            >
              <span className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-xs text-gray-400">Auto</span>
            </PhotoChoice>
            {withPhotos.map(a => (
              <PhotoChoice
                key={a.id} selected={avatarAccountId === a.id} disabled={busy !== null}
                onSelect={() => run('avatar', () => api('/api/account/avatar', { method: 'PATCH', body: JSON.stringify({ accountId: a.id }) }))}
                label={label(a.provider)} hint={a.email ?? undefined}
              >
                <Avatar src={a.image!} size={48} />
              </PhotoChoice>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function PhotoChoice({ selected, disabled, onSelect, label, hint, children }: {
  selected: boolean; disabled: boolean; onSelect: () => void; label: string; hint?: string; children: React.ReactNode
}) {
  return (
    <button
      type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onSelect}
      className={cn(
        'flex flex-col items-center gap-1.5 rounded-xl border p-3 min-w-[96px] transition-colors disabled:opacity-60',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500',
        selected ? 'border-red-700 bg-red-950/30' : 'border-line hover:border-gray-500',
      )}
    >
      {children}
      <span className="font-condensed text-xs tracking-wider uppercase text-white">{label}</span>
      {hint && <span className="text-[11px] text-gray-500 max-w-[120px] truncate">{hint}</span>}
    </button>
  )
}
