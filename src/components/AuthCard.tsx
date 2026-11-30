// Shared shell for /login and /join.
export function AuthCard({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center min-h-[70vh]">
      <div className="relative overflow-hidden bg-panel border border-line rounded-2xl p-10 w-full max-w-sm text-center space-y-8">
        <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-red-600 to-transparent" />
        <div className="absolute inset-0 fuel-stripe opacity-30 pointer-events-none" />

        <div className="relative space-y-2">
          <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500">
            Fuel Log
          </p>
          <h1 className="font-display text-6xl tracking-wide text-white">
            FILL<br /><span className="text-red-600">&apos;ER</span> UP
          </h1>
          <p className="text-sm text-gray-400 pt-2">
            {subtitle}
          </p>
        </div>

        {children}

        <p className="relative text-xs text-gray-500 space-x-3">
          <a href="/privacy" className="hover:text-gray-300">Privacy</a>
          <a href="/terms" className="hover:text-gray-300">Terms</a>
        </p>
      </div>
    </div>
  )
}

export function AuthError({ message }: { message: string }) {
  return (
    <p role="alert" className="relative text-sm text-red-300 bg-red-950/40 border border-red-900/60 rounded-xl p-3 text-left">
      {message}
    </p>
  )
}
