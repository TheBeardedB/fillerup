// Shared shell for /login and /join.
export function AuthCard({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center min-h-[70vh]">
      <div className="relative overflow-hidden bg-[#111118] border border-[#1e1e2e] rounded-2xl p-10 w-full max-w-sm text-center space-y-8">
        <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-red-600 to-transparent" />
        <div className="absolute inset-0 fuel-stripe opacity-30 pointer-events-none" />

        <div className="relative space-y-2">
          <p className="font-condensed text-xs tracking-[0.3em] uppercase text-red-500">
            Fuel Log
          </p>
          <h1 className="font-display text-6xl tracking-widest text-white">
            FILL<br /><span className="text-red-600">&apos;ER</span> UP
          </h1>
          <p className="font-condensed text-sm text-gray-500 tracking-widest uppercase pt-1">
            {subtitle}
          </p>
        </div>

        {children}
      </div>
    </div>
  )
}

export function AuthError({ message }: { message: string }) {
  return (
    <p role="alert" className="relative text-sm text-red-400 border border-red-900/50 bg-red-950/30 rounded-xl px-4 py-3">
      {message}
    </p>
  )
}
