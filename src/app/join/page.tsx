import { configuredProviders } from '@/lib/providers'
import { JoinView } from './JoinView'

// Read provider credentials at request time, not build time.
export const dynamic = 'force-dynamic'

export default function JoinPage() {
  return <JoinView providers={configuredProviders()} />
}
