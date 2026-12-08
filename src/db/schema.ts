import { type AnyPgColumn, primaryKey, pgTable, serial, date, numeric, timestamp, varchar, integer, boolean, text, pgEnum, char, uniqueIndex } from 'drizzle-orm/pg-core'

export const maintenanceTypeEnum = pgEnum('maintenance_type', ['oil_change', 'tire_rotation', 'tire_change'])

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 320 }),
  name: varchar('name', { length: 200 }),
  isAdmin: boolean('is_admin').default(false).notNull(),
  disabledAt: timestamp('disabled_at'),
  // Which linked account's profile photo to show. Null = most recently used account with a photo.
  avatarAccountId: integer('avatar_account_id').references((): AnyPgColumn => accounts.id, { onDelete: 'set null' }),
  // Read it through the garage access helper, which ignores a car outside the user's garage.
  activeVehicleId: integer('active_vehicle_id').references((): AnyPgColumn => vehicles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// One row per linked sign-in provider identity. Identity is (provider, providerAccountId), never email.
export const accounts = pgTable('accounts', {
  id:                serial('id').primaryKey(),
  userId:            integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  provider:          varchar('provider', { length: 32 }).notNull(),
  providerAccountId: varchar('provider_account_id', { length: 255 }).notNull(),
  email:             varchar('email', { length: 320 }),
  // Provider profile photo URL (https only), refreshed on each sign-in.
  image:             varchar('image', { length: 1024 }),
  createdAt:         timestamp('created_at').defaultNow().notNull(),
  lastUsedAt:        timestamp('last_used_at'),
}, (t) => ({
  providerAccountIdx: uniqueIndex('accounts_provider_account_idx').on(t.provider, t.providerAccountId),
}))

// Single-use invite links. Only the SHA-256 hex of the token is stored.
// userId set = claim invite (attaches the signing-in provider to that existing user).
export const invites = pgTable('invites', {
  id:        serial('id').primaryKey(),
  tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
  note:      varchar('note', { length: 200 }),
  userId:    integer('user_id').references(() => users.id),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt:    timestamp('used_at'),
  usedBy:    integer('used_by').references(() => users.id),
  revokedAt: timestamp('revoked_at'),
})

// Each user owns exactly one garage; the unique owner_id enforces it. Others reach it through garage_access.
export const garages = pgTable('garages', {
  id:        serial('id').primaryKey(),
  ownerId:   integer('owner_id').references(() => users.id).notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const garageAccessLevelEnum = pgEnum('garage_access_level', ['view', 'log', 'manage'])

// One row per user a garage is shared with. The owner never has a row.
export const garageAccess = pgTable('garage_access', {
  garageId:  integer('garage_id').references(() => garages.id, { onDelete: 'cascade' }).notNull(),
  userId:    integer('user_id').references(() => users.id).notNull(),
  level:     garageAccessLevelEnum('level').notNull(),
  grantedBy: integer('granted_by').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.garageId, t.userId] }),
}))

export const vehicles = pgTable('vehicles', {
  id:        serial('id').primaryKey(),
  // Who added the car. The garage's owner owns it; access comes from garageId.
  userId:    integer('user_id').references(() => users.id).notNull(),
  garageId:  integer('garage_id').references(() => garages.id).notNull(),
  name:      varchar('name', { length: 100 }).notNull(),
  year:      integer('year'),
  make:      varchar('make', { length: 50 }),
  model:     varchar('model', { length: 50 }),
  trimLevel: varchar('trim_level', { length: 100 }),
  color:          varchar('color', { length: 50 }),
  licensePlate:   varchar('license_plate', { length: 200 }),
  initialMileage: integer('initial_mileage'),
  // Spec fields
  vehicleType: varchar('vehicle_type', { length: 50 }),   // e.g. "Truck", "SUV"
  engineType:  varchar('engine_type',  { length: 100 }),  // e.g. "4.0L V6"
  oilType:     varchar('oil_type',     { length: 50 }),   // e.g. "5W-30"
  tireSize:    varchar('tire_size',    { length: 50 }),   // e.g. "265/70R16"
  oilFilters:  text('oil_filters'),                       // JSON: [{"brand":"Fram","number":"PH3614"}]
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const fillups = pgTable('fillups', {
  id:             serial('id').primaryKey(),
  vehicleId:      integer('vehicle_id').references(() => vehicles.id, { onDelete: 'cascade' }),
  date:           date('date').notNull(),
  odometer:       numeric('odometer', { precision: 10, scale: 1 }).notNull(),
  cost:           numeric('cost',     { precision: 8,  scale: 2 }).notNull(),
  gallons:        numeric('gallons',  { precision: 8,  scale: 3 }).notNull(),
  // Derived — stored for convenience, always recalculable
  dolPerGallon:   numeric('dol_per_gallon',  { precision: 8, scale: 4 }),
  milesPerGallon: numeric('miles_per_gallon',{ precision: 8, scale: 4 }),
  milesTravelled: numeric('miles_travelled', { precision: 10, scale: 1 }),
  // Who added the fill-up; null for rows from before sharing existed.
  createdBy:      integer('created_by').references(() => users.id),
  createdAt:      timestamp('created_at').defaultNow().notNull(),
})

export const maintenance = pgTable('maintenance', {
  id:        serial('id').primaryKey(),
  vehicleId: integer('vehicle_id').references(() => vehicles.id, { onDelete: 'cascade' }).notNull(),
  type:      maintenanceTypeEnum('type').notNull(),
  date:      date('date').notNull(),
  odometer:  numeric('odometer', { precision: 10, scale: 1 }),
  cost:      numeric('cost',     { precision: 8,  scale: 2 }),
  notes:     text('notes'),
  details:   text('details'),  // JSON for type-specific fields
  // Who added the record; null for rows from before sharing existed.
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export type Vehicle     = typeof vehicles.$inferSelect
export type NewVehicle   = typeof vehicles.$inferInsert
export type Fillup       = typeof fillups.$inferSelect
export type NewFillup    = typeof fillups.$inferInsert
export type Maintenance  = typeof maintenance.$inferSelect
export type User         = typeof users.$inferSelect
export type Account      = typeof accounts.$inferSelect
export type Invite       = typeof invites.$inferSelect
export type Garage       = typeof garages.$inferSelect
export type GarageAccess = typeof garageAccess.$inferSelect
export type GarageAccessLevel = (typeof garageAccessLevelEnum.enumValues)[number]
