import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/db'
import { users, type User } from '@/db/schema'

/**
 * The signed-in user, loaded by the id carried in the session.
 * Returns null when signed out, unknown or disabled. Never creates a user:
 * accounts are created only by redeeming an invite at sign-in.
 */
export async function getCurrentUser(): Promise<User | null> {
  const session = await getServerSession(authOptions)
  const id = session?.user?.id
  if (typeof id !== 'number') return null

  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1)
  if (!user || user.disabledAt) return null
  return user
}
