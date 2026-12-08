# Shared garages design

Date: 2026-11-30. Status: PR 1 shipped; the rest is superseded by `2026-12-08-garage-access-design.md`.

## Intent

A household shares its cars in one garage. Every member sees and logs every car.
Today each car belongs to one user through `vehicles.user_id`.

## Goals

1. Members of one garage see, log and edit every car in it.
2. The garage creator invites existing users inside the app. No link or email is sent.
3. An existing user who joins brings their cars into the shared garage.
4. A person who leaves or is removed takes the cars they own.
5. A car's owner can give it to another member of the garage.
6. Each member picks their own active car.
7. New fill-ups and service records show who added them.

## Non-goals

- Garage invites for people without an account. Only an admin invite link creates an account.
- Sharing a single car with someone outside the household.
- Roles beyond "creator" and "member".
- Membership in more than one garage at a time.
- Showing who added records that exist before this change.

## Anti-goals

- Any route that checks access its own way. One helper decides access.
- A car that another garage can see after its owner leaves.

## Decisions made with the owner

| Topic | Decision |
|---|---|
| Use case | Household sharing cars. |
| Existing cars on join | Merge into the shared garage. |
| Cars on leave or removal | The person takes the cars they own. The owner is whoever added the car, before or after joining. |
| Who a creator can invite | Existing users only. |
| How a garage invite arrives | Inside the app, not by link or email. |
| How the creator finds a person | Picks from a list of all active users. |
| Changing a car's owner | The owner can assign the car to another member. |
| Build approach | New tables and one access helper. The goal is maintainability. |

## Approaches considered

1. **New tables and one access helper (chosen).** `garages`, `garage_members` and `vehicles.garage_id`. One helper replaces the 22 inline owner checks in 11 files.
2. **Database-enforced access (row-level security).** The app uses one database login. Each query would need extra per-request setup. Too much setup for a household app.
3. **Keep user ownership and add a sharing lookup.** Every check gets a join. Garage access and car ownership stay mixed up.

## Data model

New tables:

- `garages`: `id`, `created_by` (FK `users`, not null), `created_at`.
- `garage_members`: `garage_id` (FK `garages`, cascade), `user_id` (FK `users`, unique), `joined_at`. The unique `user_id` enforces one garage per user.

Changed tables:

- `vehicles.garage_id`: FK `garages`, not null.
- `vehicles.user_id`: keeps its column name. It means the car's owner. Adding a car sets it to the person who adds it. Leave uses it.
- `vehicles.is_active`: removed.
- `users.active_vehicle_id`: FK `vehicles`, on delete set null. It replaces `is_active`.
- `fillups.created_by` and `maintenance.created_by`: FK `users`, nullable. Old rows stay null.
- `garage_invites`: `id`, `garage_id` (FK `garages`, cascade), `invited_user_id` (FK `users`), `invited_by` (FK `users`), `created_at`. Unique on (`garage_id`, `invited_user_id`). Accepting or declining deletes the row. The sign-up `invites` table does not change.

## Access rules

One module, `src/lib/garage/`, owns every rule below. Routes and pages call it. They never compare `vehicles.user_id` themselves.

- `getGarageId(userId)`: the user's garage.
- `findAccessibleVehicle(userId, vehicleId)`: the car, or null if it is not in the user's garage.
- A query helper scopes vehicle lists to the user's garage.

Rules:

1. Any member can view, log, edit and import for any car in the garage.
2. Only the car's owner, or the creator, can delete it. (Claude's call: deleting removes every fill-up.)
3. Only the creator can invite and remove members.
4. The creator cannot leave while other members remain. The creator can remove them instead. (Claude's call: this avoids a transfer step.)
5. An unknown or inaccessible car returns 404, as today.
6. Only the car's owner can assign it to another member. The new owner must be a member of the same garage. (Claude's call: the creator cannot reassign other members' cars.)
7. The "cannot delete the only vehicle" guard counts cars in the garage, not cars per user. (Claude's call.)
8. A disabled member stays in the garage. Their cars stay too. (Claude's call.)
9. An admin can remove any member from any garage. This covers a disabled creator. (Claude's call.)

## Flows

**Creating users.** Every path that creates a user also creates their garage and membership in one transaction. Today that path is `redeemInvite` in `src/lib/identity/repo.ts`.

**Garage invite.** The creator picks a person from a list on the garage page. The list shows every active user who is not already a member or invited. Each entry shows the user's name, or their email when the name is empty. The app creates a `garage_invites` row. (Owner's decision: the user set is small, so a list is fine.)

**Joining.** The invited user sees pending invites on their garage page. Accepting moves their cars to the shared garage. Their old garage and membership row are deleted. If their current garage has other members, they must leave it first. Declining deletes the invite. The creator can cancel a pending invite.

**Leave or removal.** In one transaction:
1. Create a new garage for the person.
2. Move their membership to it.
3. Move cars that person owns to the new garage.
4. Clear `active_vehicle_id` for remaining members who pointed at a moved car.
Fill-ups other members logged on a moved car go with the car.
A person who owns no cars gets an empty garage. The existing "add your first car" flow handles it.

**Assign a car.** The owner picks another member on the car's page. The app updates `vehicles.user_id`. Nothing else moves.

**Active car.** "Set as active" writes `users.active_vehicle_id`. The entry and import pages read it. If it is null or points outside the garage, they fall back to the first car.

**"Added by".** Fill-up and service record lists show the adding member's name when the garage has 2 or more members.

## Migration

One SQL migration:
1. Create a garage and membership for every user.
2. Set `vehicles.garage_id` from `vehicles.user_id`.
3. Copy each user's `is_active` car to `users.active_vehicle_id`.
4. Make `vehicles.garage_id` not null and drop `vehicles.is_active`.

If any car has a null `user_id`, the migration stops with an error. Production has 1 user and 2 cars, so this needs a check before the deploy.

## Other places that change

- Admin users list: `vehicleCount` counts cars by `vehicles.user_id`. It keeps that meaning. The list also shows each user's garage. (Claude's call.)
- `recalcVehicleFillups` locks the vehicle row. Leave and join must take the same lock order.
- `src/db/seed.ts` must create a garage.

## Delivery

3 pull requests:
1. Garages, the access helper, the migration and the per-user active car. No visible change for a single user.
2. Garage invites, members list and joining.
3. Leave, removal, assigning a car and "added by" names.

## Left to the builder

- Garage page layout for members and invites.
- Error copy for invalid garage invites.
- Test layout, following the existing database tests in CI.
