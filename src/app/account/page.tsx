import { redirect } from 'next/navigation'
import { db } from '@/db'
import { getCurrentUser } from '@/lib/current-user'
import { listAccounts } from '@/lib/account/service'
import { configuredProviders } from '@/lib/providers'
import { AccountView } from '@/components/account/AccountView'

export const dynamic = 'force-dynamic'

export default async function AccountPage({ searchParams }: { searchParams: { error?: string; linked?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const { accounts, avatarAccountId } = await listAccounts(db, user.id)
  return (
    <AccountView
      name={user.name}
      accounts={accounts.map(a => ({ ...a, createdAt: a.createdAt.toISOString(), lastUsedAt: a.lastUsedAt?.toISOString() ?? null }))}
      avatarAccountId={avatarAccountId}
      providers={configuredProviders()}
      error={searchParams.error ?? null}
      linked={searchParams.linked === '1'}
    />
  )
}
