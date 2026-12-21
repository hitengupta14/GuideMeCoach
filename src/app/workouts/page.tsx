'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { X } from 'lucide-react'
import WorkoutLogger from '@/components/WorkoutLogger'
import { ExercisePicker, type PickerExercise } from '@/components/train/ExercisePicker'
import { useSession } from '@/hooks/useSession'
import { csrfFetch } from '@/lib/csrf-client'
import { Button, PageHeader, Panel, Skeleton } from '@/components/ui'

type PlannedExercise = {
  exerciseId: string
  exerciseName: string
  sets: number
  reps: string
  restSeconds?: number
}

/** Train → Log a workout: choose exercises, then log them set by set. */
export default function WorkoutsPage() {
  const { user, isLoading } = useSession()
  const [selected, setSelected] = useState<PlannedExercise[]>([])
  const [workoutMeta, setWorkoutMeta] = useState<{ dayName?: string; planId?: string } | null>(null)
  const [logging, setLogging] = useState(false)

  // A plan day started from Today or the planner hands its exercises over in sessionStorage.
  useEffect(() => {
    const savedWorkout = sessionStorage.getItem('workoutExercises')
    if (!savedWorkout) return
    sessionStorage.removeItem('workoutExercises')
    const savedMeta = sessionStorage.getItem('workoutMeta')
    sessionStorage.removeItem('workoutMeta')
    try {
      const exercises = JSON.parse(savedWorkout)
      if (!Array.isArray(exercises) || exercises.length === 0) return
      // One-off hand-over from another page, read once on arrival.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelected(exercises)
      if (savedMeta) setWorkoutMeta(JSON.parse(savedMeta))
      setLogging(true)
    } catch {
      // A damaged hand-over just means choosing exercises by hand.
    }
  }, [])

  const toggle = (exercise: PickerExercise) => {
    setSelected((prev) =>
      prev.some((e) => e.exerciseId === exercise.id)
        ? prev.filter((e) => e.exerciseId !== exercise.id)
        : [...prev, { exerciseId: exercise.id, exerciseName: exercise.name, sets: 3, reps: '10', restSeconds: 90 }]
    )
  }

  const favorite = async (exercise: PickerExercise) => {
    if (!user) return
    try {
      const res = await csrfFetch(`/api/users/${user.id}/favorites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exerciseId: exercise.id }),
      })
      if (!res.ok) throw new Error()
      toast.success(`${exercise.name} saved.`)
    } catch {
      toast.error(`${exercise.name} could not be saved.`)
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-content space-y-4 px-4 py-8" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!user) return null

  if (logging && selected.length > 0) {
    return (
      <div className="mx-auto max-w-reading px-4 pt-6">
        <WorkoutLogger
          planExercises={selected}
          dayName={workoutMeta?.dayName}
          planId={workoutMeta?.planId}
          onDiscarded={() => {
            setLogging(false)
            setWorkoutMeta(null)
          }}
        />
      </div>
    )
  }

  const selectedIds = new Set(selected.map((e) => e.exerciseId))

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-8">
      <PageHeader title="Log a workout" description="Choose the exercises you are doing today, then log each set." />

      {selected.length > 0 && (
        <Panel title={`Your workout (${selected.length})`}>
          <ol className="space-y-2">
            {selected.map((ex, idx) => (
              <li key={ex.exerciseId} className="flex items-center justify-between gap-3 rounded-control bg-raised px-3 py-1">
                <span className="text-fg">
                  <span className="tabular mr-2 text-muted">{idx + 1}.</span>
                  {ex.exerciseName}
                </span>
                <button
                  type="button"
                  onClick={() => setSelected((prev) => prev.filter((e) => e.exerciseId !== ex.exerciseId))}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-control text-muted hover:bg-surface hover:text-fg"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                  <span className="sr-only">Remove {ex.exerciseName}</span>
                </button>
              </li>
            ))}
          </ol>
          <Button className="mt-4" size="lg" fullWidth onClick={() => setLogging(true)}>
            Start workout
          </Button>
        </Panel>
      )}

      <Panel title="Exercises">
        <ExercisePicker selectedIds={selectedIds} onToggle={toggle} onFavorite={favorite} />
      </Panel>
    </div>
  )
}
