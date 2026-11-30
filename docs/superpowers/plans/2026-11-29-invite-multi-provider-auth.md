# Invite-only multi-provider sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace email-keyed, open GitHub sign-up with a provider-agnostic identity layer where new accounts come only from single-use invite links, plus an admin dashboard, account linking, Google, and later Apple.

**Architecture:** A new `accounts` table maps `(provider, provider_account_id)` to `users.id`. One pure decision function, `resolveSignIn`, called from NextAuth's `signIn` callback, decides sign-in / redeem invite / link / refuse using a repository interface (Drizzle implementation in prod, in-memory fake in tests). The JWT carries `userId` + `isAdmin`; `getCurrentUser()` loads the user by id and never creates one.

**Tech Stack:** Next.js 14 App Router, NextAuth 4.24 (JWT sessions, no adapter), Drizzle 0.31 + Postgres, Vitest (new, dev only), Railway.

**Spec:** Claude Doc "Fillerup: invite-only multi-provider sign-in design" — https://claude.ai/artifact/5nbWHkzKDzuje8Be6ajV2m

## Global Constraints

- Stay on NextAuth v4; no Auth.js v5. JWT sessions; no database adapter.
- Schema changes only through `npm run db:generate` (Drizzle migrations); they run on `npm start` on Railway.
- Nothing matches identity on email. No provider-specific identity code; GitHub, Google and Apple go through the same path.
- Invites: 32 random bytes, base64url; store only SHA-256 hex of the token; single use; default expiry 7 days.
- Invite cookie `fu_invite` (30 min) and link cookie `fu_link` (10 min): httpOnly, Secure, `SameSite=None`, path `/`.
- Users are never deleted; disable only (`disabled_at`).
- Refusal redirect: `/login?error=NotInvited`; copy "You need an invite to sign up." Invalid invite copy: "This invite has expired or was already used."
- UI matches the existing dark theme (`bg-[#111118]`, `border-[#1e1e2e]`, `font-condensed` uppercase buttons).

## Review Focus

1. An invite redeemed twice at once (two tabs/phones): exactly one account is created; the second is refused. → Task 3 test `redeem is single-use under race`.
2. Someone who already has an account opens a fresh invite and signs in with the same provider: they land in their existing account and the invite stays unused. → Task 2 test `existing account wins over invite`.
3. A disabled user with a valid session or a claim invite: refused / treated as signed out. → Task 2 test `disabled user refused`, Task 4 test `getCurrentUser returns null for disabled`.
4. A stale, expired or revoked invite cookie still in the browser: refused with NotInvited, nothing created. → Task 2 test `expired or revoked invite refused`.
5. A link cookie for user A while the provider account already belongs to user B: refused, no rows change. → Task 2 test `link to account owned by another user refused`.

---

## PR 1 — Identity layer and invites core

### Task 1: Schema, migration, test runner

**Files:**
- Modify: `src/db/schema.ts` (users; add `accounts`, `invites`)
- Create: `drizzle/00xx_*.sql` + meta (generated)
- Modify: `package.json` (add `vitest` devDependency, `"test": "vitest run"`)
- Create: `vitest.config.ts` (resolve alias `@` → `./src`)
- Modify: `.github/workflows/*` build job: add `npm test` step

**Interfaces — Produces:**
- `users`: add `isAdmin: boolean('is_admin').default(false).notNull()`, `disabledAt: timestamp('disabled_at')`; `email` becomes nullable, drop `.unique()`.
- `accounts`: `id serial pk`, `userId integer not null → users.id onDelete cascade`, `provider varchar(32) not null`, `providerAccountId varchar(255) not null`, `email varchar(320)`, `createdAt`, `lastUsedAt timestamp`; `uniqueIndex('accounts_provider_account_idx').on(provider, providerAccountId)`.
- `invites`: `id serial pk`, `tokenHash char(64) not null unique`, `note varchar(200)`, `userId integer → users.id` (claim invites only), `createdBy integer → users.id`, `createdAt`, `expiresAt timestamp not null`, `usedAt`, `usedBy integer → users.id`, `revokedAt`.

- [ ] **Step 1:** Edit schema, run `npm run db:generate`. Expected: one new SQL file with `CREATE TABLE "accounts"`, `CREATE TABLE "invites"`, `ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL`, drop of the users email unique constraint, two `ADD COLUMN`s. Read it; no `DROP TABLE`.
- [ ] **Step 2:** Apply against a local Postgres with a copy of prod-shaped data (`npm run db:migrate`). Expected: success, existing user row intact.
- [ ] **Step 3:** Add Vitest + a trivial `src/lib/identity/__tests__/smoke.test.ts`; `npm test` PASS; `npm run build` PASS.
- [ ] **Step 4:** Commit `feat(db): accounts and invites tables, user admin/disabled flags`.

### Task 2: `resolveSignIn` decision function

**Files:**
- Create: `src/lib/identity/types.ts`, `src/lib/identity/resolve.ts`
- Test: `src/lib/identity/__tests__/resolve.test.ts` (+ `fake-repo.ts` in-memory `IdentityRepo`)

**Interfaces — Produces:**
```ts
export type SignInInput = {
  provider: string; providerAccountId: string; email: string | null; name: string | null
  inviteTokenHash: string | null          // from fu_invite, already hashed
  linkUserId: number | null               // from a verified fu_link
  now: Date
}
export type SignInResult =
  | { ok: true; userId: number; via: 'existing' | 'link' | 'invite' | 'claim' }
  | { ok: false; reason: 'disabled' | 'not_invited' | 'already_linked_elsewhere' }

export interface IdentityRepo {
  findAccount(provider: string, providerAccountId: string): Promise<{ userId: number } | null>
  getUser(id: number): Promise<{ id: number; isAdmin: boolean; disabledAt: Date | null } | null>
  touchAccount(provider: string, providerAccountId: string, now: Date): Promise<void>
  addAccount(a: { userId: number; provider: string; providerAccountId: string; email: string | null }): Promise<void>
  // Atomically: mark invite used (only if unused, unrevoked, unexpired at `now`),
  // create user if invite.userId is null, add account. Returns null if the invite was not redeemable.
  redeemInvite(tokenHash: string, account: { provider: string; providerAccountId: string; email: string | null; name: string | null }, now: Date):
    Promise<{ userId: number; claim: boolean } | null>
  // Read-only check used to refuse disabled claim targets before redeeming.
  peekInvite(tokenHash: string, now: Date): Promise<{ userId: number | null } | null>
}
export function resolveSignIn(input: SignInInput, repo: IdentityRepo): Promise<SignInResult>
```

Order (from spec): existing account → link intent → invite/claim → refuse. Every branch that lands on a user checks `disabledAt`.

- [ ] **Step 1: Write failing tests** in `resolve.test.ts`:
  - `existing account signs in` → `{ok:true, via:'existing'}`, `touchAccount` called.
  - `existing account wins over invite` → `via:'existing'`; invite still unused in fake repo.
  - `disabled user refused` (existing account) → `{ok:false, reason:'disabled'}`.
  - `link attaches provider` → `via:'link'`, account row added for `linkUserId`.
  - `link to account owned by another user refused` → `reason:'already_linked_elsewhere'`, fake repo unchanged.
  - `invite creates user` → `via:'invite'`, new user + account, invite `usedAt` set.
  - `claim invite attaches to existing user` → `via:'claim'`, `userId` = invite's `userId`, no new user.
  - `claim invite for disabled user refused` → `reason:'disabled'`, invite still unused.
  - `expired or revoked invite refused` → `reason:'not_invited'`, nothing created.
  - `no invite, no account refused` → `reason:'not_invited'` (run once each with provider `github` and `google` to pin "no provider special-casing").
- [ ] **Step 2:** `npx vitest run src/lib/identity` → FAIL (module not found).
- [ ] **Step 3:** Implement `resolveSignIn` in `resolve.ts`; fake repo honors the same atomic semantics.
- [ ] **Step 4:** `npx vitest run src/lib/identity` → PASS.
- [ ] **Step 5:** Commit `feat(auth): provider-agnostic sign-in decision`.

### Task 3: Drizzle repo and token/cookie helpers

**Files:**
- Create: `src/lib/identity/repo.ts` (`drizzleIdentityRepo: IdentityRepo`)
- Create: `src/lib/identity/tokens.ts`
- Test: `src/lib/identity/__tests__/tokens.test.ts`, `src/lib/identity/__tests__/repo.test.ts` (runs only when `TEST_DATABASE_URL` is set; `describe.skipIf`)

**Interfaces — Produces:**
```ts
export function generateInviteToken(): { token: string; tokenHash: string } // 32 bytes base64url; sha256 hex
export function hashToken(token: string): string                            // sha256 hex
export function signValue(value: string): string                            // `${value}.${hmacSha256(NEXTAUTH_SECRET) base64url}`
export function verifySignedValue(signed: string): string | null            // timing-safe compare
export const INVITE_COOKIE = 'fu_invite'; export const LINK_COOKIE = 'fu_link'
export const crossSiteCookie: { httpOnly: true; secure: true; sameSite: 'none'; path: '/' }
```
`fu_link` value = `signValue(`${userId}:${expiresAtMs}:${nonce}`)`; add `parseLinkCookie(raw, now): number | null` (returns userId if signature valid and unexpired).

- [ ] **Step 1: Failing tests:** `hashToken` is deterministic 64-hex; `generateInviteToken().tokenHash === hashToken(token)`; `verifySignedValue(signValue('x')) === 'x'`; tampered signature → `null`; `parseLinkCookie` expired → `null`.
- [ ] **Step 2:** Repo test `redeem is single-use under race`: create invite, `Promise.all` two `redeemInvite` calls with different provider accounts → exactly one non-null, exactly one new user.
- [ ] **Step 3:** Implement. `redeemInvite` runs in `db.transaction`: `UPDATE invites SET used_at=now, used_by=? WHERE token_hash=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now RETURNING user_id`; zero rows → return null. Insert user (if needed) first inside the tx so `used_by` is known, or update `used_by` after insert.
- [ ] **Step 4:** `npm test` PASS (repo test with `TEST_DATABASE_URL` locally).
- [ ] **Step 5:** Commit `feat(auth): drizzle identity repo and signed cookie helpers`.

### Task 4: Wire NextAuth and `getCurrentUser`

**Files:**
- Modify: `src/lib/auth.ts` (callbacks)
- Create: `src/types/next-auth.d.ts` (`Session.user.id: number`, `Session.user.isAdmin: boolean`; `JWT.userId`, `JWT.isAdmin`)
- Modify: `src/lib/current-user.ts` — replace `getOrCreateCurrentUser` with `getCurrentUser`; **delete** `claimLegacyVehiclesForOwner` (email-based)
- Modify (rename call only): `src/app/page.tsx`, `src/app/garage/[id]/page.tsx`, `src/app/api/fillups/route.ts`, `src/app/api/fillups/import/route.ts`, `src/app/api/maintenance/route.ts`, `src/app/api/maintenance/[id]/route.ts`, `src/app/api/vehicles/route.ts` (also drop the `claimLegacyVehiclesForOwner` call), `src/app/api/vehicles/[id]/route.ts`, `src/app/api/vehicles/[id]/export/route.ts`, `src/app/api/vehicles/[id]/license-plate/route.ts`
- Test: `src/lib/__tests__/current-user.test.ts`

**Interfaces:**
- Consumes: `resolveSignIn`, `drizzleIdentityRepo`, `hashToken`, `parseLinkCookie`, cookie names.
- Produces: `getCurrentUser(): Promise<User | null>` (same row shape as before).

Callbacks:
- `signIn({ account, profile, user })`: build `SignInInput` from `account.provider`, `account.providerAccountId`, `user.email`, `user.name`, `cookies().get(INVITE_COOKIE)` (hash it), `parseLinkCookie(cookies().get(LINK_COOKIE))`. Call `resolveSignIn`. On success delete both cookies (via `cookies().set(name, '', {...crossSiteCookie, maxAge: 0})`) and return `true`. On failure return `'/login?error=NotInvited'` (`'/account?error=AlreadyLinked'` for `already_linked_elsewhere` when a link cookie was present; `'/login?error=Disabled'` for disabled).
- `jwt({ token, account })`: when `account` present, `findAccount` → set `token.userId`, then `getUser` for `token.isAdmin`. Otherwise return token unchanged.
- `session({ session, token })`: copy `userId`/`isAdmin` onto `session.user`.
- `getCurrentUser`: `getServerSession` → `session.user.id` → select user by id → `null` if missing or `disabledAt` set.

- [ ] **Step 1: Failing test** (mock `next-auth` `getServerSession` and `@/db` with vi.mock): `getCurrentUser returns user by session id`; `getCurrentUser returns null for disabled`; `getCurrentUser returns null without session`; `getCurrentUser never inserts` (insert spy not called).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement callbacks + rename call sites. **Step 4:** `npm test` and `npm run build` PASS; `grep -rn "getOrCreateCurrentUser\|claimLegacy" src` → no results.
- [ ] **Step 5:** Commit `feat(auth): session carries user id; no implicit user creation`.

### Task 5: Invite landing and login errors

**Files:**
- Create: `src/app/invite/[token]/route.ts` (GET)
- Create: `src/app/join/page.tsx` (client; provider buttons)
- Modify: `src/app/login/page.tsx` (show `error` query copy)

**Interfaces:** Consumes `hashToken`, `drizzleIdentityRepo.peekInvite`, `INVITE_COOKIE`, `crossSiteCookie`.

- `GET /invite/[token]`: `peekInvite(hashToken(token), now)`; valid → set `fu_invite` = raw token, `maxAge: 1800`, redirect `/join`; invalid → redirect `/join?error=invalid`.
- `/join`: heading "You're invited", buttons from a shared `PROVIDERS` list (`src/lib/providers.ts`: `[{ id: 'github', label: 'GitHub' }]` for now; later tasks append) calling `signIn(id, { callbackUrl: '/' })`; `?error=invalid` shows the invalid copy and no buttons.
- `/login`: `NotInvited` → "You need an invite to sign up."; `Disabled` → "This account has been disabled."; buttons from `PROVIDERS`.

- [ ] **Step 1:** Manual check script in PR description (no UI test framework): valid token → cookie set (DevTools shows `SameSite=None; Secure; HttpOnly`) and `/join`; reused token → invalid copy.
- [ ] **Step 2:** `npm run build` PASS. **Step 3:** Commit `feat(auth): invite landing page`.

### Task 6: Bootstrap script

**Files:**
- Create: `scripts/admin-claim.mjs` (plain Node + `pg`, no TS build)
- Modify: `package.json` → `"admin:claim": "node scripts/admin-claim.mjs"`

Behaviour: `--user-id <n>` required. In one transaction: `UPDATE users SET is_admin = true WHERE id = $1` (error if 0 rows); insert invite with `user_id = $1`, `created_by = $1`, `expires_at = now() + interval '1 day'`, `token_hash` = sha256 hex of a fresh 32-byte base64url token (same algorithm as `hashToken`). Print `${NEXTAUTH_URL}/invite/<token>`.

- [ ] **Step 1:** Run locally against the migrated DB: prints a URL; DB shows `is_admin = true` and one invite with `user_id` set.
- [ ] **Step 2:** End-to-end locally: open link → `/join` → GitHub → lands on dashboard with existing vehicles; `accounts` has one `github` row for that user; a second run of the same link → invalid copy.
- [ ] **Step 3:** Commit `feat(auth): admin:claim bootstrap script`.
- [ ] **Step 4 (deploy, PR 1 only):** after merge + Railway deploy, run `railway run npm run admin:claim -- --user-id <your id>` (needs the public `DATABASE_URL`), open the link, sign in with GitHub. Sign-in is closed between deploy and this step.

## PR 2 — Admin dashboard

### Task 7: Admin API

**Files:**
- Create: `src/lib/admin.ts` — `requireAdmin(): Promise<User>` (throws/returns 404 response when `!user?.isAdmin`)
- Create: `src/app/api/admin/invites/route.ts` (GET list, POST create), `src/app/api/admin/invites/[id]/route.ts` (DELETE = revoke, sets `revoked_at`), `src/app/api/admin/users/route.ts` (GET), `src/app/api/admin/users/[id]/route.ts` (PATCH `{ disabled: boolean }`)
- Test: `src/app/api/admin/__tests__/admin.test.ts` (mock `getCurrentUser`, `@/db`)

**Interfaces — Produces:**
- `POST /api/admin/invites` body `{ note?: string; expiresInDays?: number (1–30, default 7); userId?: number }` → `{ id, url }` (url shown once; never returned by GET).
- `GET /api/admin/invites` → `[{ id, note, userId, createdAt, expiresAt, usedAt, usedByName, revokedAt, status: 'pending'|'used'|'expired'|'revoked' }]`.
- `GET /api/admin/users` → `[{ id, name, email, isAdmin, disabledAt, createdAt, lastSignInAt (max accounts.last_used_at), providers: string[], vehicleCount }]`.
- `PATCH /api/admin/users/[id]` → 400 if `id` is the caller (an admin can't disable themselves).

- [ ] **Step 1: Failing tests:** non-admin gets 404 on each route; `expiresInDays: 31` → 400; create returns a URL whose token hashes to the stored `tokenHash`; GET never includes `tokenHash`; self-disable → 400.
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3:** Commit `feat(admin): invites and users API`.

### Task 8: Admin UI and nav

**Files:**
- Create: `src/app/admin/page.tsx` (server; `notFound()` unless admin), `src/components/admin/InvitesPanel.tsx`, `src/components/admin/UsersPanel.tsx`
- Modify: `src/components/Nav.tsx` (Admin link when `session.user.isAdmin`; Account link for all signed-in users, pointing to `/account` which arrives in PR 4 — hide until then via a `false` flag removed in Task 10)

Two tabs. Invites: form (note, expiry days, optional "claim for user" select) → shows the URL once with a copy button; table with status and Revoke. Users: table with providers, vehicle count, last sign-in, Disable/Enable.

- [ ] **Step 1:** `npm run build` PASS. **Step 2:** Manual: create invite, copy link, open in a private window → `/join`; revoke → link shows invalid copy; disable a test user → their next page load is signed-out behavior. **Step 3:** Commit `feat(admin): dashboard UI`.

## PR 3 — Google

### Task 9: Google provider

**Files:** Modify `src/lib/auth.ts` (add `GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! })`, default `openid email profile` scope), `src/lib/providers.ts` (append `{ id: 'google', label: 'Google' }`), README env section.

- [ ] **Step 1:** Create the OAuth client in Google Cloud Console; redirect URIs `https://<railway host>/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/google`; set env vars on Railway and in `.env.local`.
- [ ] **Step 2:** Manual: new invite → `/join` → Google on iPhone Safari → new account with empty garage; `/login` → Google without invite and without account → "You need an invite to sign up."
- [ ] **Step 3:** Commit `feat(auth): Google sign-in`.

## PR 4 — Account linking

### Task 10: `/account` page and link API

**Files:**
- Create: `src/app/api/account/link/route.ts` (POST `{ provider }` → requires `getCurrentUser`, sets `fu_link` with `maxAge: 600`, returns `{ ok: true }`), `src/app/api/account/accounts/route.ts` (GET list; DELETE `?provider=` unlinks, 400 if it's the last account), `src/app/account/page.tsx`
- Modify: `src/components/Nav.tsx` (remove the Task 8 flag)
- Test: `src/app/api/account/__tests__/account.test.ts`

Client flow: Link button → `POST /api/account/link` → `signIn(provider, { callbackUrl: '/account?linked=1' })`. Task 4's `signIn` callback already handles the cookie.

- [ ] **Step 1: Failing tests:** link without session → 401; unlink last account → 400; unlink other user's account impossible (DELETE scoped to `user.id`).
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3:** Manual: GitHub user links Google, signs out, signs in with Google → same vehicles. Link a Google account that already belongs to another user → `/account?error=AlreadyLinked` with copy "That account is already linked to another user."
- [ ] **Step 4:** Commit `feat(account): link and unlink providers`.

## PR 5 — Apple

### Task 11: Apple provider

**Files:** Modify `src/lib/auth.ts` (`AppleProvider({ clientId: process.env.APPLE_ID!, clientSecret: process.env.APPLE_SECRET! })`), `src/lib/providers.ts` (append `{ id: 'apple', label: 'Apple' }`); Create `scripts/apple-secret.mjs` (reads `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_ID`, `.p8` path; prints an ES256 JWT with `exp` = now + 180 days).

- [ ] **Step 1:** Apple Developer: App ID with Sign in with Apple, Services ID (= `APPLE_ID`), domain + return URL `https://<railway host>/api/auth/callback/apple`, `.p8` key. Generate `APPLE_SECRET` with the script; set on Railway. Add a calendar reminder for 170 days out.
- [ ] **Step 2:** Manual on iPhone Safari against the Railway host (Apple rejects localhost): invite → Apple with Hide My Email → account created, `accounts.email` is a `privaterelay.appleid.com` address; sign out and back in → same account. Confirms `fu_invite` survives Apple's cross-site form POST.
- [ ] **Step 3:** Commit `feat(auth): Sign in with Apple`.
