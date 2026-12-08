'use client'
import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

// Shared primitives so screens stop re-inlining the same Tailwind strings.
// Touch targets are at least 44px tall (Apple HIG) unless `size="sm"`, which
// keeps a 44px hit area via padding on the wrapper where it is used.

type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost'
type ButtonSize = 'sm' | 'md' | 'lg'

const variantCls: Record<ButtonVariant, string> = {
  primary:     'bg-red-700 hover:bg-red-600 active:bg-red-800 text-white border border-transparent',
  secondary:   'border border-line text-gray-300 hover:text-white hover:border-gray-500',
  destructive: 'border border-red-900/60 text-red-400 hover:text-red-300 hover:border-red-700',
  ghost:       'text-gray-400 hover:text-white',
}

const sizeCls: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-[36px] px-3 text-xs rounded-lg',
  md: 'min-h-[44px] px-4 text-sm rounded-xl',
  lg: 'min-h-[52px] px-6 text-sm rounded-xl',
}

export const buttonCls = (variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', extra?: string) =>
  cn(
    'inline-flex items-center justify-center gap-2 font-condensed tracking-wider uppercase select-none',
    'transition-colors disabled:opacity-50 disabled:pointer-events-none',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-ink',
    variantCls[variant], sizeCls[size], extra,
  )

export const Button = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }
>(function Button({ variant, size, className, type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={buttonCls(variant, size, className)} {...props} />
})

/** Toggle chip. Pass `role="radio"` for single-select groups. */
export function Chip({
  selected, className, role, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) {
  return (
    <button
      type="button"
      role={role}
      aria-pressed={role === 'radio' ? undefined : selected}
      aria-checked={role === 'radio' ? selected : undefined}
      className={cn(
        'min-h-[44px] px-4 rounded-xl border font-condensed text-sm tracking-wider uppercase transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500',
        selected
          ? 'bg-red-700/30 border-red-700 text-white'
          : 'border-line text-gray-400 hover:text-white hover:border-gray-500',
        className,
      )}
      {...props}
    />
  )
}

export function Panel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('bg-panel border border-line rounded-2xl', className)} {...props} />
}

/** Small caps label used above values and form fields. */
export const labelCls = 'font-condensed text-xs tracking-[0.12em] uppercase text-gray-400'

export const inputCls = cn(
  'w-full min-h-[44px] bg-ink border border-line rounded-xl px-4 py-2.5 font-body text-base text-white',
  'placeholder:text-gray-500 transition-colors',
  'focus:outline-none focus:border-red-600 focus:ring-2 focus:ring-red-900',
)

// iOS Safari draws date inputs with their own minimum width, inner padding and centred value, so
// the closed field comes out wider and taller than the text inputs around it. Add to type="date".
export const dateInputCls = cn(
  'appearance-none min-w-0',
  '[&::-webkit-date-and-time-value]:text-left [&::-webkit-datetime-edit]:p-0',
  '[&::-webkit-datetime-edit-month-field]:py-0 [&::-webkit-datetime-edit-day-field]:py-0',
  '[&::-webkit-datetime-edit-year-field]:py-0 [&::-webkit-datetime-edit-text]:py-0',
)

export function Field({
  label, htmlFor, children, className,
}: { label: string; htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className={cn(labelCls, 'block')}>{label}</label>
      {children}
    </div>
  )
}

export function Stat({
  label, value, sub, className,
}: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <Panel className={cn('rounded-xl p-4', className)}>
      <div className={cn(labelCls, 'mb-2')}>{label}</div>
      <div className="font-display text-3xl text-white leading-none">{value}</div>
      {sub && <div className="font-condensed text-xs text-gray-400 mt-1.5">{sub}</div>}
    </Panel>
  )
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <Panel className="text-center px-6 py-12 space-y-3">
      <p className="font-condensed text-base tracking-wider uppercase text-gray-300">{title}</p>
      {body && <p className="text-sm text-gray-400 max-w-sm mx-auto">{body}</p>}
      {action && <div className="pt-2">{action}</div>}
    </Panel>
  )
}

/** Average and best MPG pair used in the dashboard and vehicle heroes. */
export function MpgMeter({ values }: { values: number[] }) {
  const avg  = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
  const best = values.length ? Math.max(...values) : null
  return (
    <div className="flex gap-6 sm:gap-8 shrink-0">
      <div className="text-center">
        <div className="font-display text-5xl sm:text-6xl text-white leading-none">{avg != null ? avg.toFixed(1) : '—'}</div>
        <div className={cn(labelCls, 'mt-1')}>Avg MPG</div>
      </div>
      <div className="w-px bg-line" />
      <div className="text-center">
        <div className="font-display text-5xl sm:text-6xl text-emerald-400 leading-none">{best != null ? best.toFixed(1) : '—'}</div>
        <div className={cn(labelCls, 'mt-1')}>Best MPG</div>
      </div>
    </div>
  )
}
