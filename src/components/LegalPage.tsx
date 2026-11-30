import Link from 'next/link'

// Shared shell for /privacy and /terms. Public: no session needed.
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="max-w-2xl mx-auto space-y-6 text-gray-300 leading-relaxed">
      <header className="space-y-1">
        <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500">Fill &apos;Er Up</p>
        <h1 className="font-display text-5xl tracking-wide text-white">{title}</h1>
        <p className="text-xs text-gray-500">Last updated {updated}</p>
      </header>
      <div className="space-y-5 [&_h2]:font-condensed [&_h2]:uppercase [&_h2]:tracking-wider [&_h2]:text-white [&_h2]:text-lg [&_h2]:pt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
        {children}
      </div>
      <footer className="pt-4 border-t border-line text-sm text-gray-400 flex gap-4">
        <Link href="/privacy" className="hover:text-white">Privacy</Link>
        <Link href="/terms" className="hover:text-white">Terms</Link>
        <Link href="/login" className="hover:text-white">Sign in</Link>
      </footer>
    </article>
  )
}
