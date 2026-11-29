import { describe, expect, it } from 'vitest'
import { calcDerived } from './utils'

describe('calcDerived', () => {
  it('computes $/gal, miles and MPG from the previous odometer', () => {
    const d = calcDerived(10_000, 10_300, 40, 10)
    expect(d.dolPerGallon).toBe(4)
    expect(d.milesTravelled).toBe(300)
    expect(d.milesPerGallon).toBe(30)
  })

  it('returns null miles and MPG for the first fill-up', () => {
    const d = calcDerived(null, 10_300, 40, 10)
    expect(d.dolPerGallon).toBe(4)
    expect(d.milesTravelled).toBeNull()
    expect(d.milesPerGallon).toBeNull()
  })

  it('treats a previous odometer of 0 as known', () => {
    expect(calcDerived(0, 250, 30, 10).milesTravelled).toBe(250)
  })

  it('returns null $/gal and MPG when gallons is zero', () => {
    const d = calcDerived(10_000, 10_300, 40, 0)
    expect(d.dolPerGallon).toBeNull()
    expect(d.milesTravelled).toBe(300)
    expect(d.milesPerGallon).toBeNull()
  })

  it('handles fractional values', () => {
    const d = calcDerived(1000.5, 1312.7, 45.67, 11.234)
    expect(d.dolPerGallon).toBeCloseTo(4.0653, 4)
    expect(d.milesTravelled).toBeCloseTo(312.2, 6)
    expect(d.milesPerGallon).toBeCloseTo(27.791, 3)
  })
})
