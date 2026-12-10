import Link from 'next/link'
import { EmptyState, buttonCls } from '@/components/ui'

export function NoLoggableCar() {
  return (
    <EmptyState
      title="No car to log to"
      body="Add a car to your garage, or ask a garage owner for Log access."
      action={<Link href="/garage?new=1" className={buttonCls('primary')}>Add a car</Link>}
    />
  )
}
