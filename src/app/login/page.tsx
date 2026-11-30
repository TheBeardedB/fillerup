'use client'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { AuthCard, AuthError } from '@/components/AuthCard'
import { ProviderButtons } from '@/components/ProviderButtons'
import { AUTH_ERROR_COPY } from '@/lib/providers'

function Login() {
  const { data: session } = useSession()
  const router = useRouter()
  const error = useSearchParams().get('error')

  useEffect(() => {
    if (session) router.push('/')
  }, [session, router])

  return (
    <AuthCard subtitle="Sign in to continue">
      {error && <AuthError message={AUTH_ERROR_COPY[error] ?? 'Sign-in failed. Please try again.'} />}
      <ProviderButtons />
    </AuthCard>
  )
}

export default function LoginPage() {
  return <Suspense><Login /></Suspense>
}
