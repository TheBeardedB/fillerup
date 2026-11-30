'use client'
import { useState } from 'react'
import { Chip } from '@/components/ui'
import { InvitesPanel } from './InvitesPanel'
import { UsersPanel } from './UsersPanel'

const TABS = [{ id: 'invites', label: 'Invites' }, { id: 'users', label: 'Users' }] as const
type Tab = (typeof TABS)[number]['id']

export function AdminDashboard({ selfId }: { selfId: number }) {
  const [tab, setTab] = useState<Tab>('invites')
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">Admin</p>
        <h1 className="font-display text-5xl tracking-wide text-white">DASHBOARD</h1>
      </div>
      <div role="radiogroup" aria-label="Admin section" className="flex gap-2">
        {TABS.map(t => (
          <Chip key={t.id} role="radio" selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</Chip>
        ))}
      </div>
      {tab === 'invites' ? <InvitesPanel /> : <UsersPanel selfId={selfId} />}
    </div>
  )
}
