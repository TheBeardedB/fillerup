import { describe, it, expect } from 'vitest'
import { safeImageUrl } from '../image'

describe('safeImageUrl', () => {
  it('keeps https URLs', () => {
    expect(safeImageUrl('https://avatars.githubusercontent.com/u/1?v=4')).toBe('https://avatars.githubusercontent.com/u/1?v=4')
  })
  it.each([null, undefined, '', 'http://x/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', `https://x/${'a'.repeat(1100)}`, 'not a url'])(
    'drops %j', v => expect(safeImageUrl(v as any)).toBeNull(),
  )
})
