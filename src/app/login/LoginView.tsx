'use client'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { AuthCard, AuthError } from '@/components/AuthCard'
import { ProviderButtons } from '@/components/ProviderButtons'
import { AUTH_ERROR_COPY, type ProviderId } from '@/lib/providers'

export function LoginView({ providers }: { providers: ProviderId[] }) {
  return (
    <Suspense>
      <Login providers={providers} />
    </Suspense>
  )
}

function Login({ providers }: { providers: ProviderId[] }) {
  const { data: session } = useSession()
  const router = useRouter()
  const errorCode = useSearchParams().get('error')
  const errorMsg = errorCode ? (AUTH_ERROR_COPY[errorCode] ?? "Sign-in didn't work. Try again.") : null

  useEffect(() => {
    if (session) router.push('/')
  }, [session, router])

  return (
    <AuthCard subtitle="Invite only. Sign in with an account you've already linked, or open your invite link.">
      {errorMsg && <AuthError message={errorMsg} />}
      <ProviderButtons providers={providers} />
    </AuthCard>
  )
}
