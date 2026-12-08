// Local development only: sign in as a user without OAuth. Finds the user by name, or creates
// them with their own garage, then prints a NextAuth session cookie signed with NEXTAUTH_SECRET.
//
//   node --env-file=.env.local scripts/dev-session.mjs --name Ann [--admin]
//
// Set the printed cookie on http://localhost:3000 (browser dev tools, or Playwright's
// context.addCookies). Use a separate browser profile per user to test two garage members.
// A user created here matches createUserWithGarage in src/lib/garage/users.ts: one owned garage.
import { encode } from 'next-auth/jwt'
import pg from 'pg'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function fail(message) {
  console.error(`dev-session: ${message}`)
  process.exit(1)
}

const args = process.argv.slice(2)
const nameIdx = args.indexOf('--name')
const name = nameIdx >= 0 ? args[nameIdx + 1] : undefined
const makeAdmin = args.includes('--admin')
if (!name) fail('usage: node --env-file=.env.local scripts/dev-session.mjs --name <name> [--admin]')

// A cookie signed with the production secret would sign anyone in, so refuse anything not local.
if (process.env.NODE_ENV === 'production') fail('refusing to run with NODE_ENV=production')
const { DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL = 'http://localhost:3000' } = process.env
if (!DATABASE_URL || !LOCAL_HOSTS.has(new URL(DATABASE_URL).hostname)) fail('DATABASE_URL must point at a local database')
const appUrl = new URL(NEXTAUTH_URL)
if (!LOCAL_HOSTS.has(appUrl.hostname)) fail('NEXTAUTH_URL must be a local address')
if (!NEXTAUTH_SECRET) fail('NEXTAUTH_SECRET is not set')

const client = new pg.Client({ connectionString: DATABASE_URL })
await client.connect()
try {
  await client.query('BEGIN')
  let { rows: [user] } = await client.query('SELECT id, is_admin FROM users WHERE name = $1 ORDER BY id LIMIT 1', [name])
  if (!user) {
    ;({ rows: [user] } = await client.query('INSERT INTO users (name) VALUES ($1) RETURNING id, is_admin', [name]))
    await client.query('INSERT INTO garages (owner_id) VALUES ($1)', [user.id])
    console.error(`Created user ${name} (id ${user.id}) with their own garage.`)
  }
  if (makeAdmin && !user.is_admin) {
    await client.query('UPDATE users SET is_admin = true WHERE id = $1', [user.id])
    user.is_admin = true
  }
  await client.query('COMMIT')

  const token = await encode({
    secret: NEXTAUTH_SECRET,
    token: { name, sub: String(user.id), userId: user.id, isAdmin: user.is_admin },
  })
  const cookieName = appUrl.protocol === 'https:' ? '__Secure-next-auth.session-token' : 'next-auth.session-token'
  console.error(`Session for ${name} (user ${user.id}). Set this cookie on ${appUrl.origin}:`)
  console.log(`${cookieName}=${token}`)
} catch (err) {
  await client.query('ROLLBACK')
  fail(err.message)
} finally {
  await client.end()
}
