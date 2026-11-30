'use client'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { isActivePath } from './Nav'

// iPhone-style bottom tab bar: thumb-reachable, translucent, safe-area aware.
// Logging a fill-up is the primary action, so it sits in the middle and is filled.
export function TabBar() {
  const { data: session } = useSession()
  const path = usePathname()
  if (!session) return null

  return (
    <nav
      aria-label="Primary"
      className="sm:hidden fixed bottom-0 inset-x-0 z-20 border-t border-white/10 bg-panel/80 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-4 h-16">
        <Tab href="/"       label="Home"   active={isActivePath(path, '/')}       icon={<HomeIcon />} />
        <Tab href="/entry"  label="Log"    active={isActivePath(path, '/entry')}  icon={<PumpIcon />} primary />
        <Tab href="/garage" label="Garage" active={isActivePath(path, '/garage')} icon={<CarIcon />} />
        <Tab href="/upload" label="Import" active={isActivePath(path, '/upload')} icon={<ImportIcon />} />
      </ul>
    </nav>
  )
}

function Tab({ href, label, icon, active, primary }: {
  href: string; label: string; icon: React.ReactNode; active: boolean; primary?: boolean
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'h-full flex flex-col items-center justify-center gap-1 font-condensed text-[11px] tracking-wider uppercase transition-colors',
          active ? 'text-white' : 'text-gray-400',
        )}
      >
        <span className={cn(
          'h-8 flex items-center justify-center',
          primary ? 'w-11 h-8 rounded-full bg-red-700 text-white' : active ? 'text-red-500' : '',
        )}>
          {icon}
        </span>
        {label}
      </Link>
    </li>
  )
}

const iconProps = {
  viewBox: '0 0 24 24', className: 'w-6 h-6 fill-none stroke-current',
  strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
}
function HomeIcon()   { return <svg {...iconProps}><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></svg> }
function PumpIcon()   { return <svg {...iconProps} className="w-5 h-5 fill-none stroke-current"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16" /><path d="M3 21h12" /><path d="M7 8h4" /><path d="M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3" /></svg> }
function CarIcon()    { return <svg {...iconProps}><path d="M5 17h14v-4l-2-5H7l-2 5z" /><circle cx="7.5" cy="17.5" r="1.5" /><circle cx="16.5" cy="17.5" r="1.5" /></svg> }
function ImportIcon() { return <svg {...iconProps}><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M5 21h14" /></svg> }
