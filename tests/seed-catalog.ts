/** Loads the real exercise library into the test database (idempotent), for tests that build plans. */
import { inArray } from 'drizzle-orm'
import { db } from '@/db'
import { exerciseMuscles, exercises, muscleGroups } from '@/db/schema'
import { allSeedExercises } from '@/db/seed-data'
import { seedMuscleGroups } from '@/db/seed-data/muscle-groups'

export async function seedCatalog() {
  await db.insert(muscleGroups).values(seedMuscleGroups).onConflictDoNothing()
  const groups = await db.select({ id: muscleGroups.id, name: muscleGroups.name }).from(muscleGroups)
  const groupId = new Map(groups.map((g) => [g.name, g.id]))
  const rows = allSeedExercises.map(({ muscleGroups: _m, ...rest }: any) => rest)
  for (let i = 0; i < rows.length; i += 200) {
    await db.insert(exercises).values(rows.slice(i, i + 200)).onConflictDoNothing()
  }
  const ids = new Map(
    (await db.select({ id: exercises.id, slug: exercises.slug }).from(exercises).where(inArray(exercises.slug, rows.map((r: any) => r.slug))))
      .map((r) => [r.slug, r.id])
  )
  const links = allSeedExercises.flatMap((e: any) =>
    ((e.muscleGroups || []) as Array<{ muscleGroup: string; role: string }>).map((m) => ({
      exerciseId: ids.get(e.slug)!,
      muscleGroupId: groupId.get(m.muscleGroup)!,
      role: m.role,
    }))
  )
  for (let i = 0; i < links.length; i += 500) {
    await db.insert(exerciseMuscles).values(links.slice(i, i + 500) as any).onConflictDoNothing()
  }
}
