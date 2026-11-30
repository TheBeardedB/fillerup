'use client'
import Link from 'next/link'
import { useSession, signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Avatar } from '@/components/account/Avatar'

export const NAV_ITEMS = [
  { href: '/',       label: 'Home' },
  { href: '/entry',  label: 'Log Fill-Up' },
  { href: '/garage', label: 'Garage' },
  { href: '/upload', label: 'Import' },
] as const

export function isActivePath(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(href + '/')
}

export function Nav() {
  const { data: session } = useSession()
  const path = usePathname()

  return (
    <nav className="border-b border-line bg-ink/80 backdrop-blur-md sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
      <div className="h-0.5 bg-gradient-to-r from-transparent via-red-600 to-transparent" />

      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 min-h-[44px] group" aria-label="Fill 'Er Up home">
            <GaugeSvg />
            <div className="flex flex-col leading-none">
              <span className="font-display text-xl tracking-wider text-white whitespace-nowrap group-hover:text-red-400 transition-colors">
                FILL &apos;ER UP
              </span>
              <span className="font-condensed text-[11px] tracking-[0.15em] text-gray-400 uppercase">
                Fuel Log
              </span>
            </div>
          </Link>

          {/* Desktop links; phones use the bottom TabBar */}
          {session && (
            <div className="hidden sm:flex items-center gap-1">
              {NAV_ITEMS.map(item => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActivePath(path, item.href) ? 'page' : undefined}
                  className={cn(
                    'font-condensed text-sm tracking-wider uppercase px-3 py-2 rounded-lg transition-colors',
                    isActivePath(path, item.href) ? 'text-white bg-white/5' : 'text-gray-400 hover:text-white',
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}
        </div>

        {session ? (
          <div className="flex items-center gap-1">
            <Link
              href="/account"
              aria-label="Account"
              aria-current={isActivePath(path, '/account') ? 'page' : undefined}
              className={cn(
                'min-h-[44px] inline-flex items-center px-2 font-condensed text-xs tracking-wider uppercase transition-colors whitespace-nowrap',
                isActivePath(path, '/account') ? 'text-white' : 'text-gray-400 hover:text-white',
              )}
            >
              {session.user?.image ? <Avatar src={session.user.image} size={28} /> : 'Account'}
            </Link>
            {session.user?.isAdmin && (
              <Link
                href="/admin"
                aria-current={isActivePath(path, '/admin') ? 'page' : undefined}
                className={cn(
                  'min-h-[44px] inline-flex items-center px-2 font-condensed text-xs tracking-wider uppercase transition-colors whitespace-nowrap',
                  isActivePath(path, '/admin') ? 'text-white' : 'text-gray-400 hover:text-white',
                )}
              >
                Admin
              </Link>
            )}
            <button
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="min-h-[44px] px-2 font-condensed text-xs tracking-wider uppercase text-gray-400 hover:text-red-400 transition-colors whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        ) : (
          path !== '/login' && (
            <Link
              href="/login"
              className="min-h-[44px] inline-flex items-center px-2 font-condensed text-xs tracking-wider uppercase text-gray-400 hover:text-red-400 transition-colors"
            >
              Sign In
            </Link>
          )
        )}
      </div>
    </nav>
  )
}

function GaugeSvg() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <circle cx="14" cy="14" r="13" stroke="#dc2626" strokeWidth="1.5" />
      <circle cx="14" cy="14" r="9"  stroke="#1e1e2e" strokeWidth="5" />
      <line x1="14" y1="3"  x2="14" y2="6"  stroke="#6b7280" strokeWidth="1" />
      <line x1="25" y1="14" x2="22" y2="14" stroke="#6b7280" strokeWidth="1" />
      <line x1="3"  y1="14" x2="6"  y2="14" stroke="#6b7280" strokeWidth="1" />
      <line x1="14" y1="14" x2="20" y2="8" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="14" cy="14" r="1.5" fill="#dc2626" />
    </svg>
  )
}
