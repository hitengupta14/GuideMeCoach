import Link from 'next/link'
import { Exercise } from '@/db/schema'

interface ExerciseWithMuscles extends Exercise {
  muscles?: Array<{
    muscleGroupId: string
    muscleGroupName: string
    role: string
  }>
}

interface RelatedExercisesProps {
  currentExercise: ExerciseWithMuscles
  allExercises: ExerciseWithMuscles[]
}

export function RelatedExercises({ currentExercise, allExercises }: RelatedExercisesProps) {
  // Get muscle groups that the current exercise targets
  const currentMuscleGroups = new Set(
    (currentExercise.muscles || []).map(m => m.muscleGroupName)
  )

  // If no muscle groups, show nothing
  if (currentMuscleGroups.size === 0) {
    return null
  }

  // Find exercises that share at least one muscle group (excluding current)
  const relatedExercises = allExercises
    .filter((exercise: ExerciseWithMuscles) => {
      // Don't include the current exercise
      if (exercise.id === currentExercise.id) return false

      // Check if they share any muscle groups
      const exerciseMuscles = new Set(
        (exercise.muscles || []).map(m => m.muscleGroupName)
      )

      // Find intersection
      for (let muscle of currentMuscleGroups) {
        if (exerciseMuscles.has(muscle)) return true
      }

      return false
    })
    .slice(0, 6) // Limit to 6 exercises

  if (relatedExercises.length === 0) {
    return null
  }

  // Get the primary muscle groups for display
  const primaryMuscles = (currentExercise.muscles || [])
    .filter(m => m.role === 'primary')
    .map(m => m.muscleGroupName)
    .join(', ')

  return (
    <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
      <h3 className="text-2xl font-bold text-fg mb-2">Related Exercises</h3>
      {primaryMuscles && (
        <p className="text-sm text-muted mb-6">
          Other exercises that work {primaryMuscles}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {relatedExercises.map((exercise: ExerciseWithMuscles) => {
          // Find shared muscles
          const sharedMuscles = (exercise.muscles || [])
            .filter(m => currentMuscleGroups.has(m.muscleGroupName))
            .map(m => m.muscleGroupName)
            .slice(0, 2)
            .join(', ')

          return (
            <Link
              key={exercise.id}
              href={`/exercises/${exercise.slug}`}
              className="group p-4 bg-raised hover:bg-action-fill/10 rounded-lg border border-line hover:border-line transition"
            >
              <div className="flex items-start justify-between mb-2">
                <h4 className="font-semibold text-fg group-hover:text-action transition line-clamp-2">
                  {exercise.name}
                </h4>
                <span className="ml-2 text-xs font-medium px-2 py-1 rounded-full bg-raised group-hover:bg-action-fill/10 text-fg group-hover:text-action transition whitespace-nowrap">
                  {exercise.difficulty}
                </span>
              </div>

              <div className="flex gap-2 flex-wrap mb-3">
                <span className="text-xs px-2 py-1 rounded bg-info/10 text-info">
                  {exercise.category}
                </span>
                {exercise.location && (
                  <span className="text-xs px-2 py-1 rounded bg-success/10 text-success">
                    {exercise.location}
                  </span>
                )}
              </div>

              {sharedMuscles && (
                <p className="text-xs text-action font-medium mb-3 bg-action-fill/10 px-2 py-1 rounded inline-block">
                  Also works: {sharedMuscles}
                </p>
              )}

              <p className="text-sm text-muted line-clamp-2 mb-3">{exercise.description}</p>

              <div className="flex items-center gap-1 text-action group-hover:text-action font-medium text-sm">
                View exercise
                <span className="transition group-hover:translate-x-1">→</span>
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
