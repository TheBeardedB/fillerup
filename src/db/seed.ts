import { asc } from 'drizzle-orm'
import { db } from './index'
import { garages, vehicles } from './schema'

async function seed() {
  const existing = await db.select().from(vehicles)
  const [firstGarage] = await db.select().from(garages).orderBy(asc(garages.id)).limit(1)
  if (existing.length > 0) {
    console.log('Vehicles already exist, skipping seed')
  } else if (!firstGarage) {
    console.log('No user exists yet, skipping seed: sign in once, then run it again')
  } else {
    await db.insert(vehicles).values({
      userId:         firstGarage.ownerId,
      garageId:       firstGarage.id,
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
