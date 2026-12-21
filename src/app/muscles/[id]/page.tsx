import type { Metadata } from 'next'
import Link from 'next/link'
import { Dumbbell } from 'lucide-react'
import { notFound } from 'next/navigation'
import { db } from '@/db'
import { muscleGroups, exerciseMuscles, exercises } from '@/db/schema'
import { and, eq } from 'drizzle-orm'

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  try {
    const muscle = await db.query.muscleGroups.findFirst({
      where: eq(muscleGroups.id, params.id),
      columns: {
        displayName: true,
        description: true,
      },
    })

    if (!muscle) {
      return {
        title: 'Muscle Group | GuideMeCoach',
      }
    }

    return {
      title: `${muscle.displayName} Exercises | GuideMeCoach`,
      description: muscle.description || `Browse exercises that target ${muscle.displayName}.`,
    }
  } catch {
    return {
      title: 'Muscle Group | GuideMeCoach',
    }
  }
}

export default async function MusclePage(
  props: {
    params: Promise<{ id: string }>
  }
) {
  const params = await props.params;
  const muscleId = params.id

  const muscle = await db.query.muscleGroups.findFirst({
    where: eq(muscleGroups.id, muscleId),
  })

  if (!muscle) {
    notFound()
  }

  const muscleExercises = await db
    .select({
      id: exercises.id,
      name: exercises.name,
      slug: exercises.slug,
      category: exercises.category,
      difficulty: exercises.difficulty,
      equipment: exercises.equipment,
      thumbnailUrl: exercises.thumbnailUrl,
      role: exerciseMuscles.role,
    })
    .from(exerciseMuscles)
    .innerJoin(exercises, eq(exerciseMuscles.exerciseId, exercises.id))
    .where(
      and(
        eq(exerciseMuscles.muscleGroupId, muscleId),
        eq(exercises.reviewStatus, 'approved')
      )
    )

  const exercisesByRole = {
    primary: muscleExercises.filter((e) => e.role === 'primary'),
    secondary: muscleExercises.filter((e) => e.role === 'secondary'),
    stabilizer: muscleExercises.filter((e) => e.role === 'stabilizer'),
  }

  const roleColors: Record<string, string> = {
    primary: 'bg-danger/10 text-danger',
    secondary: 'bg-caution/10 text-caution',
    stabilizer: 'bg-info/10 text-info',
  }

  const roleLabels: Record<string, string> = {
    primary: 'Primary',
    secondary: 'Secondary',
    stabilizer: 'Stabilizer',
  }

  return (
    <div className="min-h-screen bg-raised">
      {/* Header */}
      <div className="text-fg py-8">
        <div className="container">
          <Link href="/body-map" className="text-muted hover:text-fg mb-4 inline-block">
            ← Back to Body Map
          </Link>
          <h1 className="text-3xl sm:text-4xl font-bold mb-2">{muscle.displayName}</h1>
          {muscle.description && <p className="text-muted">{muscle.description}</p>}
        </div>
      </div>

      {/* Content */}
      <div className="container py-12">
        <div className="space-y-12">
          {(['primary', 'secondary', 'stabilizer'] as const).map((role) => {
            const roleExercises = exercisesByRole[role] || []
            if (roleExercises.length === 0) return null

            return (
              <section key={role}>
                <div className="mb-6">
                  <span
                    className={`inline-block px-3 py-1 rounded-full text-sm font-semibold mb-2 ${
                      roleColors[role]
                    }`}
                  >
                    {roleLabels[role]}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold text-fg">
                    {roleLabels[role]} Exercises
                  </h2>
                  <p className="text-muted mt-1">
                    {roleExercises.length} exercises
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {roleExercises.map((exercise) => (
                    <Link key={exercise.id} href={`/exercises/${exercise.slug}`}>
                      <div className="bg-surface rounded-2xl border border-line shadow-sm hover:shadow-md transition cursor-pointer h-full overflow-hidden">
                        {/* Header */}
                        <div className="p-4 text-fg">
                          <div className="flex items-start justify-between">
                            <Dumbbell className="w-6 h-6 text-muted" aria-hidden="true" />
                            <span
                              className={`px-2 py-1 rounded text-xs font-semibold ${roleColors[role]}`}
                            >
                              {roleLabels[role]}
                            </span>
                          </div>
                          <h3 className="text-lg font-bold mt-2">{exercise.name}</h3>
                        </div>

                        {/* Content */}
                        <div className="p-4">
                          <div className="mb-3">
                            <span className="inline-block bg-raised px-2 py-1 rounded text-xs text-fg capitalize">
                              {exercise.difficulty}
                            </span>
                          </div>

                          {exercise.equipment && exercise.equipment.length > 0 && (
                            <div>
                              <p className="text-xs text-muted uppercase mb-1">
                                Equipment
                              </p>
                              <p className="text-sm text-fg">
                                {exercise.equipment.join(', ').replace(/_/g, ' ')}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* CTA */}
                        <div className="px-4 py-3 bg-raised border-t border-line">
                          <p className="text-action text-sm font-semibold">
                            View Details →
                          </p>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
