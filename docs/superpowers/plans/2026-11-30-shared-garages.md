# Shared garages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a household share one garage, where every member sees, logs and edits every car.

**Architecture:** New `garages`, `garage_members` and `garage_invites` tables. `vehicles.garage_id` decides access, and `vehicles.user_id` means the car's owner. One module, `src/lib/garage/`, holds every access rule and every membership change. Routes and pages call it and never compare `vehicles.user_id` themselves.

**Tech Stack:** Next.js 14 App Router, NextAuth v4, Drizzle 0.31 on Postgres, Vitest with DB-backed suites on `TEST_DATABASE_URL`.

**Spec:** `docs/superpowers/specs/2026-11-30-shared-garages-design.md`

## Global Constraints

- Schema changes go through `npm run db:generate`. Data backfill goes into the same generated SQL file, by hand.
- Every service function takes `db` (or `tx`) as its first parameter, like `src/lib/account/service.ts` and `src/lib/admin/service.ts`.
- An unknown or inaccessible car, fill-up, service record or invite returns 404, as today.
- Any fill-up change still calls `recalcVehicleFillups(vehicleId, tx)`.
- Membership changes lock `garages` rows `FOR UPDATE` in ascending id order before they touch `vehicles`.
- New UI uses the primitives in `src/components/ui.tsx`.
- Run `npm run lint`, `npm run typecheck` and `npm test` before each push. Ask the person before each push or PR.
- Users are never deleted. A disabled member stays in the garage with their cars.

## Review Focus

1. The same invite accepted twice at once (2 tabs): the cars move once, and the second call returns `not_found`. → Task 5 test `accept is single-use under race`.
2. A member's active car leaves with another member: the entry page falls back to the first car in the garage. → Task 8 test `leave clears active car of remaining members`, Task 2 test `getActiveVehicleId ignores a car outside the garage`.
3. An invitee who is already in a garage with other members accepts: refused with `must_leave_first`, nothing moves. → Task 5 test `accept refused while in a shared garage`.
4. A remaining member opens the URL of a car that left: 404. The person who left opens a car that stayed: 404. → Task 8 test `after leave each side loses access to the other's cars`.
5. Deleting the last car in a 2-member garage: refused with "Cannot delete the only vehicle". → Task 2 test `canDeleteVehicle refuses the last car in the garage`.

---

## PR 1 — Garages and one access helper

No visible change for a single user.

### Task 1: Schema and migration

**Files:**
- Modify: `src/db/schema.ts`
- Create: `drizzle/0013_*.sql` and meta (generated, then edited)

**Interfaces — Produces:**
- `garages`: `id serial pk`, `createdBy integer not null → users.id`, `createdAt timestamp defaultNow not null`.
- `garageMembers` (`garage_members`): `garageId integer not null → garages.id onDelete cascade`, `userId integer not null unique → users.id`, `joinedAt timestamp defaultNow not null`. Primary key `userId`.
- `vehicles.garageId`: `integer('garage_id').references(() => garages.id).notNull()`.
- `vehicles.isActive`: removed.
- `users.activeVehicleId`: `integer('active_vehicle_id').references((): AnyPgColumn => vehicles.id, { onDelete: 'set null' })`.
- Types `Garage`, `GarageMember`.

- [ ] **Step 1:** Edit the schema. Run `npm run db:generate`. Expected: one new SQL file that creates both tables and adds both columns.
- [ ] **Step 2:** Edit the SQL so it runs in this order:
  1. Stop if a car has no owner: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM vehicles WHERE user_id IS NULL) THEN RAISE EXCEPTION 'vehicles without user_id: assign them before migrating'; END IF; END $$;`
  2. Create the tables. Add `garage_id` as nullable.
  3. Insert one garage per user (`created_by = users.id`) and one membership row each.
  4. Set `vehicles.garage_id` from the owner's membership.
  5. Set `users.active_vehicle_id` from the owner's car with `is_active = true`.
  6. Set `garage_id` not null. Drop `is_active`.
- [ ] **Step 3:** Load a local Postgres at migration 0012 with 2 users and 3 cars, 1 marked active. Run `npm run db:migrate`. Expected: 2 garages, each car in its owner's garage, `active_vehicle_id` copied, `is_active` gone.
- [ ] **Step 4:** Repeat with 1 car whose `user_id` is null. Expected: the migration fails with `vehicles without user_id`.
- [ ] **Step 5:** Run `npm test`. Expected: the existing suites pass on the new schema after fixture updates.
- [ ] **Step 6:** Commit `feat(db): garages, members and per-user active car`.

### Task 2: Access helper

**Files:**
- Create: `src/lib/garage/access.ts`
- Test: `src/lib/garage/__tests__/access.test.ts`

**Interfaces — Produces:**
- `getGarageId(db: Db, userId: number): Promise<number>`. Throws if the user has no membership.
- `listGarageVehicles(db: Db, userId: number): Promise<Vehicle[]>`, ordered by name.
- `findAccessibleVehicle(db: Db, userId: number, vehicleId: number): Promise<Vehicle | null>`.
- `canDeleteVehicle(db: Db, userId: number, vehicle: Vehicle): Promise<'ok' | 'not_allowed' | 'last_vehicle'>`. Owner or garage creator only. Counts cars in the garage.
- `getActiveVehicleId(db: Db, userId: number): Promise<number | null>`. Returns `users.active_vehicle_id` only if that car is in the user's garage, else the first car by name, else null.
- `setActiveVehicle(db: Db, userId: number, vehicleId: number): Promise<boolean>`. False if the car is not accessible.
- `type Db = typeof import('@/db').db`, exported for Tasks 3 to 10.

- [ ] **Step 1:** Write tests, DB-backed, with the setup used by `src/lib/admin/__tests__/service.test.ts`:
  - `findAccessibleVehicle returns a car in the same garage and null for another garage`
  - `canDeleteVehicle allows owner and creator, refuses other members`
  - `canDeleteVehicle refuses the last car in the garage`
  - `getActiveVehicleId ignores a car outside the garage`
  - `setActiveVehicle refuses a car outside the garage`
- [ ] **Step 2:** Run `npm test -- access`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the functions with joins on `garage_members`.
- [ ] **Step 4:** Run `npm test -- access`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): one access helper for cars`.

### Task 3: Every new user gets a garage

**Files:**
- Create: `src/lib/garage/users.ts`
- Modify: `src/lib/identity/repo.ts` (`redeemInvite`, user insert at lines 61-65)
- Modify: `src/db/seed.ts` (insert the car with the first user's `garageId`; skip with a log line if no user exists)
- Test: `src/lib/identity/__tests__/repo.test.ts`

**Interfaces — Produces:**
- `createUserWithGarage(tx: Db, values: { email: string | null; name: string | null }): Promise<number>`. Inserts the user, a garage with `createdBy` set, and the membership.

- [ ] **Step 1:** Add test `redeemInvite creates a garage for a new user`. Assert 1 garage, `createdBy` = new user id, 1 membership.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement it, call it from `redeemInvite`, and update `src/db/seed.ts`.
- [ ] **Step 4:** Run `npm test -- repo`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): create a garage with every new user`.

### Task 4: Routes and pages use the helper

**Files (all 22 owner checks):**
- Modify: `src/app/page.tsx`, `src/app/garage/[id]/page.tsx`
- Modify: `src/app/api/vehicles/route.ts`, `src/app/api/vehicles/[id]/route.ts`, `src/app/api/vehicles/[id]/license-plate/route.ts`, `src/app/api/vehicles/[id]/export/route.ts`
- Modify: `src/app/api/fillups/route.ts`, `src/app/api/fillups/[id]/route.ts`, `src/app/api/fillups/import/route.ts`
- Modify: `src/app/api/maintenance/route.ts`, `src/app/api/maintenance/[id]/route.ts`

**Interfaces — Consumes:** Task 2 functions.

Rules:
- Vehicle JSON keeps an `isActive: boolean` field, computed as `v.id === await getActiveVehicleId(...)`. The entry, upload and garage pages need no change.
- `POST /api/vehicles` sets `garageId` from `getGarageId` and `userId` to the caller. If the caller has no active car, it sets this one.
- `PATCH /api/vehicles/[id]` with `isActive: true` calls `setActiveVehicle`.
- `DELETE /api/vehicles/[id]` calls `canDeleteVehicle`. `not_allowed` returns 403 `{ error: 'Only the owner or the garage creator can delete this car' }`. `last_vehicle` returns 400 `{ error: 'Cannot delete the only vehicle' }`.
- Fill-up and service record lookups join `vehicles` and check `garage_id` through the helper's query, not `user_id`.

- [ ] **Step 1:** Change each file.
- [ ] **Step 2:** Run `grep -rn "vehicles.userId" src/app`. Expected: only the insert in `POST /api/vehicles`.
- [ ] **Step 3:** Run `npm run typecheck && npm test && npm run build`. Expected: PASS.
- [ ] **Step 4:** Start the app against a local database. Log a fill-up, switch the active car and export a CSV. Expected: same behavior as before.
- [ ] **Step 5:** Commit `refactor: scope cars to the garage through one helper`.

---

## PR 2 — In-app invites and joining

### Task 5: Invite service

**Files:**
- Modify: `src/db/schema.ts`, new generated migration
- Create: `src/lib/garage/invites.ts`
- Test: `src/lib/garage/__tests__/invites.test.ts`

**Interfaces — Produces:**
- `garageInvites` (`garage_invites`): `id serial pk`, `garageId → garages.id onDelete cascade not null`, `invitedUserId → users.id not null`, `invitedBy → users.id not null`, `createdAt`. `uniqueIndex` on (`garageId`, `invitedUserId`).
- `listInvitableUsers(db, creatorId): Promise<{ id: number; label: string }[]>`. Active users, not members, not invited. `label` = name, or email if the name is empty.
- `inviteUser(db, creatorId, invitedUserId): Promise<'ok' | 'not_creator' | 'not_invitable'>`.
- `cancelInvite(db, creatorId, inviteId): Promise<'ok' | 'not_found'>`.
- `listReceivedInvites(db, userId): Promise<{ id: number; fromLabel: string }[]>`.
- `declineInvite(db, userId, inviteId): Promise<'ok' | 'not_found'>`.
- `acceptInvite(db, userId, inviteId): Promise<'ok' | 'not_found' | 'must_leave_first'>`. In one transaction: delete the invite row (0 rows = `not_found`), lock both garages, refuse if the old garage has other members, move the user's cars and membership, delete the old garage.

- [ ] **Step 1:** Write tests:
  - `only the creator can invite`
  - `listInvitableUsers excludes members, invited and disabled users`
  - `accept moves the invitee's cars and deletes their old garage`
  - `accept refused while in a shared garage`
  - `accept is single-use under race` (2 parallel `acceptInvite` calls, assert one `ok` and one `not_found`)
  - `decline and cancel delete the invite`
- [ ] **Step 2:** Run `npm test -- invites`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -- invites`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): in-app garage invites`.

### Task 6: Garage API routes

**Files:**
- Create: `src/app/api/garage/route.ts` (`GET`)
- Create: `src/app/api/garage/invites/route.ts` (`POST { userId }`)
- Create: `src/app/api/garage/invites/[id]/route.ts` (`DELETE`: cancel by creator or decline by invitee)
- Create: `src/app/api/garage/invites/[id]/accept/route.ts` (`POST`)
- Create: `src/lib/garage/members.ts` with `listMembers(db, garageId): Promise<{ id: number; label: string; isCreator: boolean }[]>`

`GET /api/garage` returns `{ isCreator, members, sentInvites, receivedInvites, invitableUsers }`. `invitableUsers` is empty for non-creators. Use `parseId`, `readJson`, `badRequest` and `notFound` from `src/lib/admin/http.ts`. `must_leave_first` returns 409 `{ error: 'Leave your current shared garage first' }`.

- [ ] **Step 1:** Implement the routes.
- [ ] **Step 2:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 3:** Commit `feat(garage): garage API routes`.

### Task 7: Members UI and admin column

**Files:**
- Create: `src/components/garage/MembersPanel.tsx`
- Modify: `src/app/garage/page.tsx` (render the panel above the car list)
- Modify: `src/lib/admin/service.ts` (`listUsers` adds `garageCreatorName: string | null`), `src/components/admin/UsersPanel.tsx`
- Test: `src/lib/admin/__tests__/service.test.ts`

The panel shows received invites with Accept and Decline first. Then members. For the creator, a user picker and an Invite button, and sent invites with Cancel. The admin users list shows "Garage: <creator name>".

- [ ] **Step 1:** Add test `listUsers returns the garage creator name`. Run it. Expected: FAIL.
- [ ] **Step 2:** Implement the service change and the UI.
- [ ] **Step 3:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4:** Start the app with 2 local users. Invite, accept and check that both see both cars.
- [ ] **Step 5:** Commit `feat(garage): members panel and invites UI`.

---

## PR 3 — Leave, remove, assign and "added by"

### Task 8: Leave and remove

**Files:**
- Modify: `src/lib/garage/members.ts`
- Test: `src/lib/garage/__tests__/members.test.ts`

**Interfaces — Produces:**
- `leaveGarage(db, userId): Promise<'ok' | 'creator_has_members' | 'alone'>`.
- `removeMember(db, actor: { id: number; isAdmin: boolean }, memberId: number): Promise<'ok' | 'not_allowed' | 'not_found'>`. Creator or admin only. The creator cannot be removed by the creator.
- Both call one private `splitOff(tx, userId)`: create a garage, move the membership, move cars where `user_id = userId`, and clear `users.active_vehicle_id` for remaining members who point at a moved car.

- [ ] **Step 1:** Write tests:
  - `leave takes the cars the person owns, including other members' fill-ups on them`
  - `leave clears active car of remaining members`
  - `after leave each side loses access to the other's cars`
  - `creator cannot leave while other members remain`
  - `admin can remove a member of any garage`
- [ ] **Step 2:** Run `npm test -- members`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -- members`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): leave and remove members`.

### Task 9: Assign a car

**Files:**
- Modify: `src/lib/garage/access.ts`
- Test: `src/lib/garage/__tests__/access.test.ts`

**Interfaces — Produces:**
- `assignVehicle(db, actorId, vehicleId, newOwnerId): Promise<'ok' | 'not_owner' | 'not_member' | 'not_found'>`. Only the current owner. The new owner must be in the same garage. Only `vehicles.user_id` changes.

- [ ] **Step 1:** Write tests `owner assigns to a member`, `creator cannot assign another member's car`, `cannot assign outside the garage`. Run them. Expected: FAIL.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run `npm test -- access`. Expected: PASS.
- [ ] **Step 4:** Commit `feat(garage): assign a car to another member`.

### Task 10: "Added by", routes and UI

**Files:**
- Modify: `src/db/schema.ts`, new generated migration (`fillups.createdBy`, `maintenance.createdBy`: `integer → users.id`, nullable)
- Modify: `src/app/api/fillups/route.ts`, `src/app/api/fillups/import/route.ts`, `src/app/api/maintenance/route.ts` (set `createdBy: user.id`)
- Modify: `src/app/garage/[id]/page.tsx` (select the adder's name and the member count)
- Modify: `src/components/FillupTable.tsx`, `src/components/MaintenanceLog.tsx` (show the name when the garage has 2 or more members)
- Create: `src/app/api/garage/leave/route.ts` (`POST`), `src/app/api/garage/members/[id]/route.ts` (`DELETE`, creator or admin), `src/app/api/vehicles/[id]/owner/route.ts` (`PUT { userId }`)
- Modify: `src/components/garage/MembersPanel.tsx` (Leave and Remove buttons), `src/components/VehicleDetail.tsx` (owner picker, shown to the owner only)
- Test: `src/lib/garage/__tests__/members.test.ts`

- [ ] **Step 1:** Add test `new fill-up records createdBy`. Run it. Expected: FAIL.
- [ ] **Step 2:** Implement the columns, routes and UI.
- [ ] **Step 3:** Run `npm run lint && npm run typecheck && npm test && npm run build`. Expected: PASS.
- [ ] **Step 4:** Start the app with 2 local users. Log a fill-up as each, assign a car, then leave. Check that the names show and the owned cars move.
- [ ] **Step 5:** Commit `feat(garage): leave, remove, assign and added-by names`.
