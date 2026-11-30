import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/current-user', () => ({ getCurrentUser: vi.fn() }))
import { parseId } from '../http'

describe('parseId', () => {
  it('accepts positive int4 ids', () => {
    expect(parseId('1')).toBe(1)
    expect(parseId('2147483647')).toBe(2147483647)
  })
  it.each(['0', '-1', '1.5', '01', '1e3', ' 1', '', 'abc', '2147483648', '9007199254740993'])(
    'rejects %j', raw => expect(parseId(raw)).toBeNull(),
  )
})
