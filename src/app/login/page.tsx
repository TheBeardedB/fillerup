import { configuredProviders } from '@/lib/providers'
import { LoginView } from './LoginView'

// Read provider credentials at request time, not build time.
export const dynamic = 'force-dynamic'

export default function LoginPage() {
  return <LoginView providers={configuredProviders()} />
}
