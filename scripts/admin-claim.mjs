// One-time bootstrap: make an existing user an admin and print a single-use claim
// invite link. Opening it and signing in with any provider attaches that provider
// to the user (keeping their vehicles).
//
//   node scripts/admin-claim.mjs --user-id 1     # manual
//   node scripts/admin-claim.mjs --from-env      # at startup; reads BOOTSTRAP_CLAIM_USER_ID,
//                                                # does nothing if unset or already claimed
//
// Token format and hash must match src/lib/identity/tokens.ts (32 random bytes
// base64url, SHA-256 hex).
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'

const args = process.argv.slice(2)
const fromEnv = args.includes('--from-env')
const idIdx = args.indexOf('--user-id')
const idArg = fromEnv ? process.env.BOOTSTRAP_CLAIM_USER_ID : (idIdx >= 0 ? args[idIdx + 1] : undefined)

if (!idArg) {
  if (fromEnv) process.exit(0)
  console.error('usage: node scripts/admin-claim.mjs --user-id <id>')
  process.exit(1)
}
const userId = Number(idArg)
if (!Number.isInteger(userId) || userId <= 0) {
  console.error(`admin-claim: invalid user id "${idArg}"`)
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  await client.query('BEGIN')
  const { rowCount } = await client.query('SELECT 1 FROM users WHERE id = $1', [userId])
  if (rowCount === 0) throw new Error(`no user with id ${userId}`)

  // Once claimed, startup must not touch the user again (e.g. re-grant a revoked admin role).
  const { rows } = await client.query('SELECT count(*)::int AS n FROM accounts WHERE user_id = $1', [userId])
  if (fromEnv && rows[0].n > 0) {
    await client.query('COMMIT')
    console.log(`admin-claim: user ${userId} already has a linked account; nothing to do. Remove BOOTSTRAP_CLAIM_USER_ID.`)
    process.exit(0)
  }

  await client.query('UPDATE users SET is_admin = true WHERE id = $1', [userId])

  // Only the newest claim link works; earlier ones (e.g. from previous restarts) are revoked.
  await client.query(
    'UPDATE invites SET revoked_at = now() WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL',
    [userId],
  )

  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  await client.query(
    `INSERT INTO invites (token_hash, note, user_id, created_by, expires_at)
     VALUES ($1, 'admin claim', $2, $2, now() + interval '1 day')`,
    [tokenHash, userId],
  )
  await client.query('COMMIT')

  const base = (process.env.NEXTAUTH_URL ?? 'http://localhost:3000').replace(/\/$/, '')
  console.log(`admin-claim: claim link for user ${userId} (single use, expires in 24h):`)
  console.log(`${base}/invite/${token}`)
} catch (err) {
  await client.query('ROLLBACK')
  console.error(`admin-claim: ${err.message}`)
  process.exit(1)
} finally {
  await client.end()
}
