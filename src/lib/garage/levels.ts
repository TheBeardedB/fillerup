// Pure access-level rules, safe to import in browser components. access.ts applies them to the database.

export type AccessLevel = 'own' | 'manage' | 'log' | 'view'
export type Action = 'view' | 'revealPlate' | 'log' | 'editAnyEntry' | 'manageCars' | 'manageAccess'

const RANK: Record<AccessLevel, number> = { view: 0, log: 1, manage: 2, own: 3 }
const MINIMUM: Record<Action, AccessLevel> = {
  view: 'view', revealPlate: 'log', log: 'log', editAnyEntry: 'manage', manageCars: 'manage', manageAccess: 'manage',
}

export function can(level: AccessLevel, action: Action): boolean {
  return RANK[level] >= RANK[MINIMUM[action]]
}

/** Log users edit only what they added; rows with no recorded adder are nobody's own. */
export function canEditEntry(level: AccessLevel, userId: number, createdBy: number | null): boolean {
  return can(level, 'editAnyEntry') || (can(level, 'log') && createdBy === userId)
}

/** The cars a user may pick on the Log and Import pages. */
export function loggableCars<T extends { level: AccessLevel }>(cars: T[]): T[] {
  return cars.filter(c => can(c.level, 'log'))
}

/** A car's name in a picker; shared cars carry their owner, like "Van (Ann's garage)". */
export function pickerLabel(car: { name: string; level: AccessLevel; ownerLabel: string }): string {
  return car.level === 'own' ? car.name : `${car.name} (${car.ownerLabel}'s garage)`
}

/** Who is looking at a car's page: decides which entries they may change and whether authors are shown. */
export type Viewer = { userId: number; level: AccessLevel; shared: boolean }
