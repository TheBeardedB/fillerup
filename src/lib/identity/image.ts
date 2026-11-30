// Provider profile photos are shown in an <img>, so only accept plain https URLs of sane length.
export function safeImageUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 1024) return null
  try {
    return new URL(raw).protocol === 'https:' ? raw : null
  } catch {
    return null
  }
}
