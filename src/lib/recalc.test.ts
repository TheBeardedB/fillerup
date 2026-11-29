import { describe, it, expect } from 'vitest'
import { recomputeDerived, type FillupRow } from './recalc'

const row = (id: number, date: string, odometer: number, gallons = 10, cost = 30, milesTravelled: string | null = null): FillupRow => ({
  id, date,
  odometer: String(odometer), cost: String(cost), gallons: String(gallons),
  dolPerGallon: null, milesPerGallon: null, milesTravelled,
})

const byId = (updates: ReturnType<typeof recomputeDerived>) =>
  Object.fromEntries(updates.map(u => [u.id, u]))

describe('recomputeDerived', () => {
  it('uses the previous fill-up by odometer, not by insertion order or date', () => {
    // id 3 is a backdated entry inserted last, sitting between 1 and 2
    const rows = [row(1, '2026-01-01', 1000), row(2, '2026-01-20', 1400), row(3, '2026-01-10', 1200)]
    const u = byId(recomputeDerived(rows))
    expect(Number(u[3].milesTravelled)).toBe(200)
    expect(Number(u[3].milesPerGallon)).toBe(20)
    expect(Number(u[2].milesTravelled)).toBe(200)
    expect(Number(u[2].milesPerGallon)).toBe(20)
  })

  it('fills MPG for the first imported row when the vehicle already had earlier data', () => {
    const rows = [row(1, '2026-01-01', 1000), row(2, '2026-02-01', 1300)]
    const u = byId(recomputeDerived(rows))
    expect(Number(u[2].milesPerGallon)).toBe(30)
  })

  it('keeps the stored milesTravelled on the lowest-odometer row (CSV baseline)', () => {
    const rows = [row(1, '2026-01-01', 1000, 10, 30, '250')]
    const u = byId(recomputeDerived(rows))
    expect(u[1].milesTravelled).toBe('250')
    expect(Number(u[1].milesPerGallon)).toBe(25)
  })

  it('drops a non-positive stored milesTravelled on the lowest-odometer row', () => {
    const rows = [row(1, '2026-01-01', 1000, 10, 30, '-100')]
    const u = byId(recomputeDerived(rows))
    expect(u[1].milesTravelled).toBeNull()
    expect(u[1].milesPerGallon).toBeNull()
  })

  it('returns only rows whose derived values changed', () => {
    const rows = [
      { ...row(1, '2026-01-01', 1000), dolPerGallon: '3' },
      { ...row(2, '2026-01-10', 1200), dolPerGallon: '3', milesTravelled: '200', milesPerGallon: '20' },
    ]
    expect(recomputeDerived(rows)).toEqual([])
  })
})
