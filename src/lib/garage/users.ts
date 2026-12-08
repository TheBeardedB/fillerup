import type { db as appDb } from '@/db'
import { garageMembers, garages, users } from '@/db/schema'

type Db = typeof appDb

/** Every user belongs to a garage, so each new user starts with their own. Run it inside a transaction. */
export async function createUserWithGarage(tx: Db, values: { email: string | null; name: string | null }): Promise<number> {
  const [user] = await tx.insert(users).values(values).returning({ id: users.id })
  const [garage] = await tx.insert(garages).values({ createdBy: user.id }).returning({ id: garages.id })
  await tx.insert(garageMembers).values({ userId: user.id, garageId: garage.id })
  return user.id
}
