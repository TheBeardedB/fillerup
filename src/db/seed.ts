import { asc } from 'drizzle-orm'
import { db } from './index'
import { garageMembers, vehicles } from './schema'

async function seed() {
  const existing = await db.select().from(vehicles)
  const [firstMember] = await db.select().from(garageMembers).orderBy(asc(garageMembers.userId)).limit(1)
  if (existing.length > 0) {
    console.log('Vehicles already exist, skipping seed')
  } else if (!firstMember) {
    console.log('No user exists yet, skipping seed: sign in once, then run it again')
  } else {
    await db.insert(vehicles).values({
      userId:         firstMember.userId,
      garageId:       firstMember.garageId,
      name:           'Suzuki Equator',
      year:           2012,
      make:           'Suzuki',
      model:          'Equator',
      color:          'Silver',
      initialMileage: 35,
    })
    console.log('Seeded: Suzuki Equator')
  }
  process.exit(0)
}

seed()
