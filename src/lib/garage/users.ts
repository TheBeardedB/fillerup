import type { db as appDb } from '@/db'
import { garages, users } from '@/db/schema'

type Db = typeof appDb

/** Every user owns exactly one garage, so each new user starts with theirs. Run it inside a transaction. */
export async function createUserWithGarage(tx: Db, values: { email: string | null; name: string | null }): Promise<number> {
  const [user] = await tx.insert(users).values(values).returning({ id: users.id })
  await tx.insert(garages).values({ ownerId: user.id })
  return user.id
}
