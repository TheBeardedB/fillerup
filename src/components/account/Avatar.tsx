import { cn } from '@/lib/utils'

// Provider profile photo. Plain <img>: the URLs are on many provider CDNs, and
// no-referrer avoids Google's avatar host refusing hot-linked requests.
export function Avatar({ src, size = 32, className }: { src: string; size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src} alt="" width={size} height={size} referrerPolicy="no-referrer"
      className={cn('rounded-full object-cover bg-white/10 shrink-0', className)}
      style={{ width: size, height: size }}
    />
  )
}
