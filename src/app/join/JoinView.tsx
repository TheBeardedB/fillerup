'use client'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { AuthCard, AuthError } from '@/components/AuthCard'
import { ProviderButtons } from '@/components/ProviderButtons'
import { AUTH_ERROR_COPY, type ProviderId } from '@/lib/providers'

function Join({ providers }: { providers: ProviderId[] }) {
  const error = useSearchParams().get('error')
  if (error) {
    return (
      <AuthCard subtitle="Invite">
        <AuthError message={AUTH_ERROR_COPY[error] ?? AUTH_ERROR_COPY.InvalidInvite} />
      </AuthCard>
    )
  }
  return (
    <AuthCard subtitle="You're invited">
      <p className="relative text-sm text-gray-400">Pick how you want to sign in.</p>
      <ProviderButtons providers={providers} />
    </AuthCard>
  )
}

export function JoinView({ providers }: { providers: ProviderId[] }) {
  return <Suspense><Join providers={providers} /></Suspense>
}
