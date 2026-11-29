import './globals.css'
import type { Metadata, Viewport } from 'next'
import { Bebas_Neue, Barlow, Barlow_Condensed } from 'next/font/google'
import { Providers } from './providers'
import { Nav } from '@/components/Nav'
import { TabBar } from '@/components/TabBar'

const display = Bebas_Neue({ subsets: ['latin'], weight: '400', variable: '--font-display', display: 'swap' })
const body = Barlow({ subsets: ['latin'], weight: ['400', '500', '600'], style: ['normal', 'italic'], variable: '--font-body', display: 'swap' })
const condensed = Barlow_Condensed({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-condensed', display: 'swap' })

export const metadata: Metadata = {
  title: "Fill 'Er Up",
  description: 'Fuel economy and maintenance tracker',
  appleWebApp: { capable: true, title: "Fill 'Er Up", statusBarStyle: 'black-translucent' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0c0c0f',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${condensed.variable}`}>
      <body className="font-body bg-ink text-gray-100 min-h-screen">
        <Providers>
          <Nav />
          <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-8">
            {children}
          </main>
          <TabBar />
        </Providers>
      </body>
    </html>
  )
}
