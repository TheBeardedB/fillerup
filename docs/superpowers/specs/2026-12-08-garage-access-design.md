# Garage access design

Date: 2026-12-08. Status: draft for approval.
Supersedes the sharing parts of `2026-11-30-shared-garages-design.md`. PR 1 of that design (garages, one access helper) is merged and deployed; its later PRs are replaced by this document.

## Intent

Every user keeps their own garage. An owner gives other users access to it, the way a code repository adds collaborators. Garages never merge. A user sees their own garage and every garage shared with them.

The earlier design merged an invitee's cars into the inviter's garage. The owner rejected that: people should keep their own garages and grant access instead.

## Goals

1. Each user owns exactly one garage. Their cars live in it.
2. An owner, or a manager, grants another user access at one of three levels: View, Log, Manage. Access applies at once. There is no invite to accept.
3. A user with access can leave a shared garage at any time.
4. The garage page shows the active car in full at the top, then the user's own garage, then the garages shared with them.
5. The Log and Import pages offer every car the user can log to.
6. Fill-ups and service records record who added them, and show it.

## Non-goals

- Invites, acceptance or notifications.
- Sharing a single car. Access is per garage.
- Owning more than one garage, or transferring a garage to another owner.
- Moving a car from one garage to another.
- A per-user oil change interval with colour warnings on the top card. Planned later (see Follow-ups).

## Anti-goals

- Any route or page that decides access itself. One function decides a user's level on a garage or car.
- A garage without exactly one owner, or an owner who can be demoted or removed.
- A manager granting Manage, or demoting or removing a manager.
- A full email address shown to another user.

## Access levels (decided with the owner)

| Ability | View | Log | Manage | Own |
|---|---|---|---|---|
| See cars, fill-ups, service records and charts; export | ✓ | ✓ | ✓ | ✓ |
| Reveal the license plate | | ✓ | ✓ | ✓ |
| Add fill-ups and service records; import CSV | | ✓ | ✓ | ✓ |
| Edit or delete entries they added | | ✓ | ✓ | ✓ |
| Edit or delete anyone's entries | | | ✓ | ✓ |
| Add, edit and delete cars | | | ✓ | ✓ |
| Grant View or Log; change someone between View and Log; remove a View or Log user | | | ✓ | ✓ |
| Grant Manage; demote or remove a manager | | | | ✓ |
| Leave the garage | ✓ | ✓ | ✓ | |

An entry with no recorded adder (rows from before this change) counts as not the Log user's own: only Manage and Own can edit it.

Rules decided with the owner after the builder check:
- **Last car:** nobody, at any level, can delete the last car in a garage, as today. A new user's empty garage is handled by the existing "add your first car" flow, so no new empty-garage states are needed.
- **Disabled users:** a disabled owner's garage and cars stay reachable by the people it is shared with. A disabled user keeps their `garage_access` rows (they cannot sign in, so the rows have no effect) and shows as "Disabled" in the Access list, where the owner or a manager can remove them. The person picker leaves disabled users out.

## Approaches considered

1. **Owner on the garage plus a separate access table (chosen).** `garages.owner_id` names the owner, one garage per user. `garage_access` holds one row per shared user and level. The database itself guarantees one owner who cannot be demoted. "Every garage I can use" is the union of my owned garage and my access rows, computed in one function.
2. **One member table with a role column, owner as role `own`.** One table to read, but the database would allow zero or two owners, or a demoted owner; the app would have to prevent it. Rejected for that risk.
3. **Per-car sharing.** Rejected: the owner wants garage-level access, and per-car rows double the access checks.

## Data model

Starting from the deployed PR 1 schema:

- `garages.created_by` becomes `owner_id` (FK `users`, not null, **unique**). The unique constraint enforces one garage per user.
- `garage_members` is dropped. Every row in it today is an owner in their own garage; the migration verifies that before dropping.
- New enum `garage_access_level`: `view`, `log`, `manage`.
- New table `garage_access`: `garage_id` (FK `garages`, cascade), `user_id` (FK `users`), `level`, `granted_by` (FK `users`), `created_at`. Primary key (`garage_id`, `user_id`). The owner never has a row; the service refuses to grant access to the owner.
- `vehicles.user_id` stops meaning "owner". It records who added the car. The garage's owner owns the car.
- `fillups.created_by` and `maintenance.created_by`: FK `users`, nullable. Old rows stay null.
- `users.active_vehicle_id` stays. It may point at a car in a shared garage where the user has Log or higher.

## Access rules

`src/lib/garage/access.ts` owns every rule. Routes and pages call it and never read `garage_access` or compare owners themselves.

- `garageLevel(userId, garageId)`: `own`, `manage`, `log`, `view` or null.
- `vehicleAccess(userId, vehicleId)`: the car and the user's level on its garage, or null.
- A query helper lists the garages and cars a user can reach, with the level.
- A permission check per action in the table above.

An unknown car, or one the user cannot reach, returns 404, as today. A reachable car where the level is too low returns 403 with a plain message.

## Pages

**Garage page** (layout C, version 3 of the mockups):
1. "Active vehicle": the active car in full, as today's card shows it (year, make, model, trim, colour, specs, oil filter, plate button), plus three stats: fill-ups, average MPG, miles since the last oil change. The top-right chip shows the user's level on that car: Own, Manage, Log or View. No other text line about the garage.
2. "My garage · N cars" with an Access button. Access opens the list of people with a level selector each, and a row to add a person (person picker plus level). Cars are one-line rows.
3. "Shared with me": one compact row per garage ("Bob's garage · 2 cars", with the level chip). Tapping opens it to its car rows and a "Leave garage" action with a confirmation. In a garage where the user has Manage, the opened garage also shows the same Access button and "+ Add vehicle" as their own garage (decided with the owner).
4. Tapping any car row expands it in place to show its details, "Set as active" when the user can log to it, and a "Full details" button to the car's page.

Text sketch:

```
ACTIVE VEHICLE
┌──────────────────────────────┐
│ VAN                     [OWN]│
│ 2012 Suzuki Equator · Silver │
│ [Fill-ups 24][MPG 18.4][Oil 2,140 mi] │
│ Type · Engine · Oil · Tires  │
│ Oil filter · Plate [Show]    │
└──────────────────────────────┘
MY GARAGE · 2 CARS      [ACCESS · 2]
│ VAN                   Active │
│ BIKE           12 fill-ups › │
│ [+ Add vehicle]              │
SHARED WITH ME
│ Bob's garage · 2 cars  [LOG] │
│ Mom's garage · 1 car  [VIEW] │
```

**Car detail page**: unchanged layout. Actions the user's level does not allow are hidden.

**Log and Import pages**: the car picker lists every car the user can log to (own garage, plus garages where they have Log or Manage). Shared cars carry the owner's name: "Van (Ann's garage)". View-only cars are not listed.

**Home dashboard**: the user's own cars, plus the active car if it is in a shared garage.

**Active car**: a user may set as active any car they can log to. If they lose that access, the active car falls back to the first car in their own garage.

**Entries**: fill-up and service record lists show who added each entry when the garage has any shared users.

**Labels**: a user is shown by name, or by masked email (`n•••@example.com`) when the name is empty. Admin pages keep full emails.

## Migration

One migration on the deployed PR 1 schema:
1. Stop with an error if any `garage_members` row is not the garage's creator, or any user has more than one garage.
2. Rename `garages.created_by` to `owner_id` and add the unique constraint.
3. Drop `garage_members`.
4. Create the enum and `garage_access`.
5. Add `created_by` to `fillups` and `maintenance`.

Production has 1 user, 1 garage and 1 car, so step 1 passes.

## Reuse from the unpushed PR 2 branch

`feat/shared-garages-pr2` is not merged. Carry over: the masked `userLabel`, the person picker and members list (as the Access list), the shared test fixtures, the error handling fixes in the panel and the garage page, and the date input fix (commit `ae00319`, branch `fix/date-input-width`). Drop: `garage_invites`, the invite routes, accept/decline/cancel, and the move-cars-on-accept logic.

## Delivery

Two pull requests, the date fix riding in the second:
1. Schema, migration, access levels and enforcement in every route, "added by" recording. A single user sees no change.
2. Garage page (layout C), access management, leave, Log/Import/dashboard changes, "added by" names, and the date fix.

## Left to the builder

- API shape for granting, changing and removing access. It must accept any garage the caller manages, not only their own.
- Wording of errors and confirmations.
- How the access list looks when it is long.
- Test layout, following the existing DB-backed suites.

## Follow-ups (not in this work)

- Per-user oil change interval, colouring the "miles since last oil change" stat as the user approaches it.
