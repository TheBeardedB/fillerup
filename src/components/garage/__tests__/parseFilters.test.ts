import { describe, it, expect } from 'vitest'
import { parseFilters } from '../CarDetails'

describe('parseFilters', () => {
  it('reads stored oil filters', () => {
    expect(parseFilters('[{"brand":"Fram","number":"PH7317"}]')).toEqual([{ brand: 'Fram', number: 'PH7317' }])
  })

  it('keeps only the well-formed entries', () => {
    expect(parseFilters('[{"brand":"Fram","number":"PH7317"},1,{"brand":"Bosch"}]')).toEqual([{ brand: 'Fram', number: 'PH7317' }])
  })

  it('returns no filters for text that is not a filter list', () => {
    for (const stored of [null, '', 'not json', 'null', '{}', '[1,"x",null]']) expect(parseFilters(stored)).toEqual([])
  })
})
