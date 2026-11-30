import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { Pool } from 'pg'

// Runs scripts/admin-claim.mjs against a throwaway Postgres (TEST_DATABASE_URL).
const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('admin-claim --from-env', () => {
  let pool: Pool
  const run = () => execFileSync('node', ['scripts/admin-claim.mjs', '--from-env'], {
    env: { ...process.env, DATABASE_URL: url, BOOTSTRAP_CLAIM_USER_ID: '1' }, encoding: 'utf8',
  })

  beforeAll(() => { pool = new Pool({ connectionString: url }) })
  afterAll(async () => { await pool.end() })
  beforeEach(async () => {
    await pool.query('TRUNCATE accounts, invites, fillups, maintenance, vehicles, users RESTART IDENTITY CASCADE')
    await pool.query("INSERT INTO users (email, name) VALUES ('o@example.com', 'O')")
  })

  it('makes the user admin and prints a claim link before the claim', async () => {
    expect(run()).toMatch(/\/invite\/[A-Za-z0-9_-]{43}/)
    expect((await pool.query('SELECT is_admin FROM users WHERE id = 1')).rows[0].is_admin).toBe(true)
  })

  it('does not re-grant admin after the user is claimed', async () => {
    await pool.query("INSERT INTO accounts (user_id, provider, provider_account_id) VALUES (1, 'github', '1')")
    // is_admin is false (an admin could have revoked it)
    expect(run()).toMatch(/nothing to do/)
    expect((await pool.query('SELECT is_admin FROM users WHERE id = 1')).rows[0].is_admin).toBe(false)
    expect((await pool.query('SELECT count(*)::int n FROM invites')).rows[0].n).toBe(0)
  })
})
