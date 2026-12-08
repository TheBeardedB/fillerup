import { describe, it, expect } from 'vitest'
import { loggableCars, pickerLabel } from '../levels'

describe('car pickers', () => {
  const cars = [
    { id: 1, name: 'Van', level: 'own' as const, ownerLabel: 'Ann' },
    { id: 2, name: 'Truck', level: 'log' as const, ownerLabel: 'Bob' },
    { id: 3, name: 'Minivan', level: 'view' as const, ownerLabel: 'Mom' },
    { id: 4, name: 'Sedan', level: 'manage' as const, ownerLabel: 'n•••@example.com' },
  ]

  it('loggableCars drops view-only cars', () => {
    expect(loggableCars(cars).map(c => c.id)).toEqual([1, 2, 4])
  })

  it('pickerLabel adds the owner for shared cars', () => {
    expect(cars.map(pickerLabel)).toEqual(['Van', "Truck (Bob's garage)", "Minivan (Mom's garage)", "Sedan (n•••@example.com's garage)"])
  })
})
