# Garage access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every user owns one garage and can share it with other users at View, Log or Manage; the garage page shows the active car, the user's garage and the garages shared with them.

**Architecture:** `garages.owner_id` (unique) names each garage's owner. `garage_access` holds one row per shared user with a level. `src/lib/garage/access.ts` computes a user's level on a garage or car and answers every permission question; routes and pages only call it. Sharing changes live in `src/lib/garage/sharing.ts`.

**Tech Stack:** Next.js 14 App Router, NextAuth v4 (JWT sessions), Drizzle 0.31 on Postgres, Vitest with DB-backed suites on `TEST_DATABASE_URL`.

**Spec:** `docs/superpowers/specs/2026-12-08-garage-access-design.md`

## Global Constraints

- Levels: `view`, `log`, `manage` stored; `own` derived from `garages.owner_id`. Ranking `view < log < manage < own`.
- Permissions exactly as the spec's access table, including: Log edits only entries it added; an entry with null `created_by` is nobody's own; only Own grants Manage or demotes/removes a manager; the owner cannot leave.
- Nobody deletes the last car in a garage.
- Unreachable car, entry or garage → 404. Reachable but level too low → 403 with a plain `{ error }` message.
- A user is shown by name, or masked email `n•••@example.com` when the name is empty. Admin pages keep full emails.
- Disabled users: keep their access rows, shown as "Disabled" in the Access list, never offered in the person picker.
- Any fill-up change still calls `recalcVehicleFillups(vehicleId, tx)`.
- Service functions take `db` (or `tx`) first, like `src/lib/account/service.ts`.
- New UI uses `src/components/ui.tsx` primitives; UI changes get a browser check (Firefox or WebKit through Playwright, launched with `env -i` because the VS Code snap leaks library paths).
- Run `npm run lint`, `npm run typecheck`, `npm test` (with `TEST_DATABASE_URL`) before each push. Ask before each push or PR. Commit at each finished task.

## Review Focus

1. A manager tries to grant Manage, or change or remove a manager → 403, nothing changes. → Task 5 test `manager cannot grant, change or remove Manage`.
2. A user loses access to the shared car that is their active car → Log page and dashboard fall back to the first car in their own garage. → Task 2 test `getActiveVehicleId falls back when access is lost`.
3. A Log user edits or deletes someone else's fill-up, or a legacy fill-up with no adder → 403. → Task 3 test `log user edits only own entries`.
4. Access is granted to the garage owner, an existing grantee, a disabled user or an unknown user → refused, no row written. → Task 5 test `grant refuses owner, existing, disabled and unknown users`.
5. A View user posts a fill-up to a shared car by id (bypassing the picker) → 403. → Task 3 test `view user cannot log`.

---

## PR A: owned garages, access levels, enforcement

A single user sees no change.

### Task 1: Schema, migration 0014 and test fixtures

**Files:**
- Modify: `src/db/schema.ts`
- Create: `drizzle/0014_*.sql` and meta (generated with `npx drizzle-kit generate`, then edited)
- Create: `src/lib/garage/__tests__/fixtures.ts` (adapt from `feat/shared-garages-pr2`)
- Modify: `src/db/__tests__/garages-migration.test.ts`, `src/lib/garage/users.ts`, `src/db/seed.ts`, the fixture setup in `src/lib/admin/__tests__/service.test.ts`, `src/lib/identity/__tests__/repo.test.ts`, `src/app/api/__tests__/garage-scope.test.ts`

**Interfaces — Produces:**
- `garages.ownerId` (`owner_id`, not null, unique, FK users). `garageMembers` removed.
- `garageAccessLevelEnum = pgEnum('garage_access_level', ['view', 'log', 'manage'])`.
- `garageAccess` (`garage_access`): `garageId` (FK garages, cascade), `userId` (FK users), `level`, `grantedBy` (FK users, not null), `createdAt`; primary key (`garageId`, `userId`). Types `GarageAccess`, `GarageAccessLevel`.
- `fillups.createdBy`, `maintenance.createdBy`: integer FK users, nullable.
- `createUserWithGarage(tx, values): Promise<number>` keeps its signature; inserts the user and a garage with `ownerId`.
- Fixtures: `openTestDb(url)`, `resetDb(db)` (`TRUNCATE users RESTART IDENTITY CASCADE`), `addUser(db, name, values?) → { userId, garageId }` (always a new owned garage), `share(db, garageId, userId, level, grantedBy?)`, `addCar(db, garageId, addedBy, name)`, `addFillup(db, vehicleId, createdBy | null)`.

`drizzle-kit generate` asks whether `owner_id` is a rename of `created_by`: answer **rename** (it prompts; run it through a pty or in a terminal).

- [ ] **Step 1:** Add migration test `migrates PR 1 garages to owned garages` in `garages-migration.test.ts`: migrate to 13 with 2 users, 2 garages, 2 member rows (each owner) and 1 car; apply all; assert `garages.owner_id` = former `created_by`, `garage_members` gone, `garage_access` empty, the car's `garage_id` unchanged.
- [ ] **Step 2:** Add test `stops when a member is not the garage creator`: a member row for user 2 in user 1's garage → migration rejects with `/garage_members that are not owners/`.
- [ ] **Step 3:** Run `TEST_DATABASE_URL=… npx vitest run src/db`. Expected: FAIL.
- [ ] **Step 4:** Edit the schema and generate. Prepend the guard to the SQL: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM garage_members m JOIN garages g ON g.id = m.garage_id WHERE m.user_id <> g.created_by) THEN RAISE EXCEPTION 'garage_members that are not owners: resolve before migrating'; END IF; END $$;`. Order: guard, rename + unique, drop `garage_members`, enum, `garage_access`, `created_by` columns.
- [ ] **Step 5:** Update `users.ts`, `seed.ts` and the three existing test files to the new schema; move garage tests onto the fixtures.
- [ ] **Step 6:** Run `npx vitest run` with `TEST_DATABASE_URL`. Expected: the migration tests pass; `access.test.ts` and `garage-scope.test.ts` may fail until Task 2 and 3 (note which).
- [ ] **Step 7:** Commit `feat(db): owned garages and garage_access levels`.

### Task 2: Access levels in `access.ts`

**Files:**
- Modify: `src/lib/garage/access.ts`
- Test: `src/lib/garage/__tests__/access.test.ts` (rewrite on the fixtures)

**Interfaces — Produces:**
- `type AccessLevel = 'own' | 'manage' | 'log' | 'view'`
- `type Action = 'view' | 'revealPlate' | 'log' | 'editAnyEntry' | 'manageCars' | 'manageAccess'`
- `can(level: AccessLevel, action: Action): boolean` — pure; minimum levels: view→view, revealPlate→log, log→log, editAnyEntry→manage, manageCars→manage, manageAccess→manage.
- `canEditEntry(level: AccessLevel, userId: number, createdBy: number | null): boolean` — manage/own always; log only when `createdBy === userId`.
- `getOwnGarageId(db, userId): Promise<number>` (replaces `getGarageId`; throws if none).
- `garageLevel(db, userId, garageId): Promise<AccessLevel | null>`.
- `inReachableGarage(db, userId)`: SQL condition on `vehicles.garage_id` (owned garage ∪ access rows). Replaces `inUserGarage`; callers must join `vehicles`.
- `type VehicleWithLevel = Vehicle & { level: AccessLevel; ownerLabel: string }`
- `listReachableVehicles(db, userId): Promise<VehicleWithLevel[]>` — own garage's cars first, then shared, each by name.
- `vehicleAccess(db, userId, vehicleId): Promise<{ vehicle: Vehicle; level: AccessLevel } | null>` (replaces `findAccessibleVehicle`).
- `canDeleteVehicle(db, userId, vehicle)` keeps `DeleteVerdict`; `not_allowed` below manage; `last_vehicle` counts the car's garage.
- `getActiveVehicleId(db, userId)`: stored id if the user's level on it is ≥ log, else first car in the own garage by name, else null.
- `setActiveVehicle(db, userId, vehicleId): Promise<boolean>` — false below log.
- `userLabel` SQL (name, else masked email), moved here from `feat/shared-garages-pr2`'s `members.ts`.
- `type VehicleWithActive` stays.

- [ ] **Step 1:** Write tests: `can follows the spec table` (table-driven over all levels and actions); `canEditEntry: log only own, null adder is nobody's`; `garageLevel returns own, each shared level, and null`; `listReachableVehicles lists own then shared with level and owner label`; `vehicleAccess is null for an unshared garage`; `canDeleteVehicle: manage and own only, never the last car`; `getActiveVehicleId falls back when access is lost` (active = shared car, delete the access row → own garage's first car); `getActiveVehicleId ignores a view-only car`; `setActiveVehicle refuses view and unshared cars`; `userLabel masks an email when the name is empty`.
- [ ] **Step 2:** Run `npx vitest run src/lib/garage`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): access levels`.

### Task 3: Enforce levels in routes and pages; record who added entries

**Files:**
- Modify: `src/app/api/vehicles/route.ts`, `vehicles/[id]/route.ts`, `vehicles/[id]/license-plate/route.ts`, `vehicles/[id]/export/route.ts`, `fillups/route.ts`, `fillups/[id]/route.ts`, `fillups/import/route.ts`, `maintenance/route.ts`, `maintenance/[id]/route.ts`, `src/app/page.tsx`, `src/app/garage/[id]/page.tsx`
- Test: `src/app/api/__tests__/garage-scope.test.ts` (rewrite on fixtures with Ann owner, Bob log, Cat view, Dan manage, Eve outsider)

**Interfaces — Consumes:** Task 2. **Produces:**
- `GET /api/vehicles` → `VehicleWithLevel & { isActive, fillupCount, licensePlate: true | null }[]`.
- `POST /api/vehicles` body may carry `garageId`; default the caller's own garage; requires `manageCars` on that garage (403 otherwise). Sets `userId` (added by) to the caller. Sets active if the caller has none (keep PR 1 behaviour).
- Fill-up, import and service record inserts set `createdBy: user.id`.
- Home page: own garage's cars, plus the active car when it is in a shared garage.

Rules: PATCH vehicle with `isActive` → `setActiveVehicle` (404 if unreachable, 403 below log); other fields → `manageCars`. DELETE vehicle → `canDeleteVehicle` (`not_allowed` → 403, `last_vehicle` → 400 `Cannot delete the only vehicle`). Plate → `revealPlate`. Export, GETs → `view`. Fill-up/maintenance POST and import → `log`. Fill-up/maintenance PATCH/DELETE → `canEditEntry` against the row's `createdBy`.

- [ ] **Step 1:** Write route tests: `view user can read and export but not log or reveal the plate`; `view user cannot log` (POST fill-up with `vehicleId` → 403); `log user logs and edits only own entries` (Bob edits his → 200, Ann's → 403, a null-adder row → 403); `manager edits any entry and car details`; `only manage and own delete cars, never the last`; `outsider gets 404 everywhere`; `new entries record createdBy`; `manager adds a car to a managed garage, log user cannot`; `home page data lists own cars plus a shared active car` (call the page's data function, or assert through `GET /api/vehicles` + `getActiveVehicleId` if the page has no seam).
- [ ] **Step 2:** Run `npx vitest run src/app/api`. Expected: FAIL.
- [ ] **Step 3:** Implement the route and page changes.
- [ ] **Step 4:** Run the full suite, `npm run lint`, `npm run typecheck`, `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): enforce access levels and record entry authors`.

PR A ends here: run `/pr-review-toolkit:review-pr` and `/security-review`, triage, ask before pushing.

---

## PR B: sharing, garage page, pickers

### Task 4: Dev session script on the new schema

**Files:** Create `scripts/dev-session.mjs` (cherry-pick `cf4da2d` from `feat/shared-garages-pr2`, then change the user creation to insert `garages (owner_id)` only); `package.json` script `dev:session`.

- [ ] **Step 1:** Cherry-pick and adapt. Run it twice against a local `fillerup_dev` with `--name Ann`; expected: one user, one garage. Run with a non-local `DATABASE_URL`; expected: refuses.
- [ ] **Step 2:** Commit `chore: dev-only session script for local sign-in`.

### Task 5: Sharing service and API

**Files:**
- Create: `src/lib/garage/sharing.ts`, `src/app/api/garages/[id]/access/route.ts` (`GET`, `POST`), `src/app/api/garages/[id]/access/[userId]/route.ts` (`PATCH`, `DELETE`), `src/app/api/garages/[id]/leave/route.ts` (`POST`)
- Test: `src/lib/garage/__tests__/sharing.test.ts`, `src/app/api/garages/__tests__/access-routes.test.ts`

**Interfaces — Consumes:** Task 2 (`garageLevel`, `userLabel`). **Produces:**
- `type AccessEntry = { userId: number; label: string; level: GarageAccessLevel; disabled: boolean }`
- `listAccess(db, actorId, garageId): Promise<AccessEntry[] | null>` — null below manage.
- `listGrantableUsers(db, actorId, garageId): Promise<{ id: number; label: string }[]>` — active users, not the owner, no access row.
- `grantAccess(db, actorId, garageId, userId, level): Promise<'ok' | 'not_found' | 'forbidden' | 'not_grantable'>`
- `changeAccess(db, actorId, garageId, userId, level): Promise<'ok' | 'not_found' | 'forbidden'>`
- `removeAccess(db, actorId, garageId, userId): Promise<'ok' | 'not_found' | 'forbidden'>`
- `leaveGarage(db, userId, garageId): Promise<'ok' | 'not_found'>` — owner gets `not_found`.
- Routes map `not_found` → 404, `forbidden` → 403, `not_grantable` → 400; bodies `{ userId, level }` / `{ level }`, validated against the enum (400).

- [ ] **Step 1:** Write service tests: `owner grants each level`; `manager grants view and log`; `manager cannot grant, change or remove Manage`; `manager changes and removes view and log users`; `view and log users cannot manage access` (→ `forbidden` or null); `grant refuses owner, existing, disabled and unknown users`; `listAccess marks disabled users`; `listGrantableUsers excludes owner, grantees and disabled users`; `leaveGarage removes the row; the owner cannot leave`; `a removed user loses reach to the garage's cars` (via `vehicleAccess`).
- [ ] **Step 2:** Write route tests: 401 signed out on every route; status mapping for each result; 400 for a bad level or id.
- [ ] **Step 3:** Run them. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run them. Expected: PASS.
- [ ] **Step 6:** Commit `feat(garage): share a garage at view, log or manage`.

### Task 6: Garage overview data

**Files:** Create `src/lib/garage/overview.ts`, `src/app/api/garages/route.ts` (`GET`). Test: `src/lib/garage/__tests__/overview.test.ts`.

**Interfaces — Produces:**
- `type CarStats = { fillupCount: number; avgMpg: number | null; milesSinceOilChange: number | null }`
- `type GarageOverview = { active: (VehicleWithLevel & CarStats) | null; own: { garageId: number; accessCount: number; cars: VehicleWithLevel[] }; shared: { garageId: number; ownerLabel: string; level: AccessLevel; cars: VehicleWithLevel[] }[] }`
- `getGarageOverview(db, userId): Promise<GarageOverview>`; shared garages ordered by owner label.
- `milesSinceOilChange` = latest fill-up odometer − odometer of the latest `oil_change` service record; null when either is missing. `avgMpg` = total miles travelled ÷ total gallons over fill-ups with `milesPerGallon` set; null when none.

- [ ] **Step 1:** Write tests: `overview lists own garage and shared garages with levels`; `active card carries stats`; `milesSinceOilChange is null without an oil change`; `a view-only shared garage appears but its cars are not the active car`.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(garage): garage overview with active car stats`.

### Task 7: Garage page (layout C)

**Files:**
- Modify: `src/app/garage/page.tsx`
- Create: `src/components/garage/ActiveCarCard.tsx`, `src/components/garage/GarageSection.tsx`, `src/components/garage/AccessPanel.tsx` (adapt `MembersPanel.tsx` from `feat/shared-garages-pr2`: load/network error handling and per-person aria-labels carry over)
- Modify: `src/components/ui.tsx` and the three date inputs (cherry-pick `ae00319` from `fix/date-input-width`)

Layout per the spec's Pages section and mockup v3: "Active vehicle" card with level chip (Own/Manage/Log/View) and the three stats; "My garage · N cars" with Access button and "+ Add vehicle"; "Shared with me" compact rows that open to car rows, "Leave garage" (with confirmation), and, at Manage, Access and "+ Add vehicle". Tapping a car row expands it with details, "Set as active" (Log or higher), and "Full details" linking to `/garage/[id]`. The existing add/edit vehicle forms and delete confirmation keep working; edit and delete appear only at Manage or Own. A refused delete shows its error.

- [ ] **Step 1:** Cherry-pick `ae00319`. Build the components and page from `GET /api/garages` and the Task 5 routes.
- [ ] **Step 2:** Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Expected: PASS.
- [ ] **Step 3:** Browser check at 390×844 with two sessions from Task 4 (Ann owner, Bob): Ann grants Bob Log; Bob sees Ann's garage under "Shared with me" with a LOG chip; Bob sets Ann's car active and sees it on top with LOG; Ann changes Bob to View; Bob's active card falls back to his own car; Bob leaves. No console errors. Screenshots to the scratchpad.
- [ ] **Step 4:** Commit `feat(garage): garage page with active car, own and shared garages`.

### Task 8: Log and Import pickers; "added by" names

**Files:** Modify `src/app/entry/page.tsx`, `src/app/upload/page.tsx`, `src/app/garage/[id]/page.tsx`, `src/components/FillupTable.tsx`, `src/components/MaintenanceLog.tsx`, `src/components/VehicleDetail.tsx`. Test: extend `src/app/api/__tests__/garage-scope.test.ts`.

- Pickers list cars from `GET /api/vehicles` with level ≥ log; shared cars read `Van (Ann's garage)`.
- The car detail page passes each entry's adder label and whether the garage has any access rows; lists show "Added by <label>" only then. Edit/delete controls show per `canEditEntry`; car edit controls per `manageCars`.

- [ ] **Step 1:** Write test `GET /api/vehicles marks levels so pickers can drop view-only cars` and `entry adder labels are masked`.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run full checks. Expected: PASS.
- [ ] **Step 5:** Browser check: Bob (Log on Ann's garage, View on Cat's) sees Ann's car in the Log picker and not Cat's; Ann's fill-up list shows "Added by Bob" for Bob's entry.
- [ ] **Step 6:** Commit `feat(garage): shared cars in pickers and entry authors`.

PR B ends here: run `/pr-review-toolkit:review-pr` and `/security-review`, triage, ask before pushing. Then delete the local branches `feat/shared-garages-pr2` and `fix/date-input-width`.
