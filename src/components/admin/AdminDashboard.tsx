'use client'
import { useState } from 'react'
import { Chip } from '@/components/ui'
import { InvitesPanel } from './InvitesPanel'
import { UsersPanel } from './UsersPanel'

const TABS = [{ id: 'invites', label: 'Invites' }, { id: 'users', label: 'Users' }] as const
type Tab = (typeof TABS)[number]['id']

export function AdminDashboard({ selfId }: { selfId: number }) {
  const [tab, setTab] = useState<Tab>('invites')

  // Radio-group keyboard pattern: arrows move (and select) between sections.
  function onArrow(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const i = (TABS.findIndex(t => t.id === tab) + step + TABS.length) % TABS.length
    setTab(TABS[i].id)
    ;(e.currentTarget.children[i] as HTMLElement | undefined)?.focus()
  }
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">Admin</p>
        <h1 className="font-display text-5xl tracking-wide text-white">DASHBOARD</h1>
      </div>
      <div role="radiogroup" aria-label="Admin section" className="flex gap-2" onKeyDown={onArrow}>
        {TABS.map(t => (
          <Chip
            key={t.id}
            role="radio"
            selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </Chip>
        ))}
      </div>
      {tab === 'invites' ? <InvitesPanel /> : <UsersPanel selfId={selfId} />}
    </div>
  )
}
