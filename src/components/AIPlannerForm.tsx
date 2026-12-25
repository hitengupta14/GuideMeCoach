'use client'

import toast from 'react-hot-toast'
import { useState } from 'react'
import Link from 'next/link'
import { Markdown } from '@/components/Markdown'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/hooks/useSession'
import { csrfFetch } from '@/lib/csrf-client'
import { AI_QUOTAS_KEY } from '@/hooks/useAIQuota'

type SavedPlan = {
  id: string
  name: string
  description: string | null
  durationWeeks: number | null
  planData: {
    weeks: Array<{
      weekNumber: number
      days: Array<{
        dayNumber: number
        dayName: string
        focusMuscles?: string[]
        exercises: Array<{
          exerciseId: string
          exerciseName?: string
          exerciseSlug?: string
          sets: number
          reps: string
          restSeconds: number
          notes?: string
        }>
      }>
    }>
  }
}

type PlanMeta = {
  progressionStrategy?: string
  deloadWeek?: string
  tips?: string[]
}

const EQUIPMENT_OPTIONS = [
  'barbell', 'dumbbells', 'kettlebells', 'resistance_bands',
  'pull_up_bar', 'bench', 'squat_rack', 'cable_machine',
  'treadmill', 'rowing_machine', 'none',
]
const PLANNER_GOALS = ['muscle_gain', 'fat_loss', 'strength', 'posture', 'sports_performance', 'general_fitness']

export default function AIPlannerForm() {
  const router = useRouter()
  const queryClient = useQueryClient()
  // Starts from the profile (the session is seeded with the page), keeping only values this form
  // offers; anything else keeps the usual default.
  const { user } = useSession({ required: false })
  const [formData, setFormData] = useState(() => {
    const goal = user?.goals?.find((g) => PLANNER_GOALS.includes(g)) ?? 'muscle_gain'
    const level = user?.experienceLevel && ['beginner', 'intermediate', 'advanced'].includes(user.experienceLevel) ? user.experienceLevel : 'intermediate'
    const place = user?.preferredLocation
    const minutes = user?.timeAvailability
    return {
      goal,
      experienceLevel: level,
      daysPerWeek: 4,
      preferredLocation: (place === 'home' || place === 'gym' || place === 'both' ? place : 'both') as 'home' | 'gym' | 'both',
      weightKg: user?.currentWeight ?? user?.weight ? String(user?.currentWeight ?? user?.weight) : '',
      equipment: (user?.availableEquipment ?? []).filter((e) => EQUIPMENT_OPTIONS.includes(e)),
      medicalConditions: [] as string[],
      duration: typeof minutes === 'number' && minutes >= 20 && minutes <= 120 ? minutes : 60,
    }
  })

  const [loading, setLoading] = useState(false)
  const [generatedPlan, setGeneratedPlan] = useState<SavedPlan | null>(null)
  const [planMeta, setPlanMeta] = useState<PlanMeta | null>(null)
  const [savedPlanId, setSavedPlanId] = useState<string | null>(null)
  const [activating, setActivating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A mistake in the form is fixed here; only a refusal or failure points to the Custom Planner.
  const [formMistake, setFormMistake] = useState(false)

  const equipmentOptions = EQUIPMENT_OPTIONS

  const goals = [
    { value: 'muscle_gain', label: 'Muscle Gain (Hypertrophy)' },
    { value: 'fat_loss', label: 'Fat Loss' },
    { value: 'strength', label: 'Strength Training' },
    { value: 'posture', label: 'Posture Correction' },
    { value: 'sports_performance', label: 'Sports Performance' },
    { value: 'general_fitness', label: 'General Fitness' },
  ]

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setFormMistake(false)
    setGeneratedPlan(null)
    setPlanMeta(null)
    setSavedPlanId(null)

    try {
      if (formData.equipment.length === 0) {
        setFormMistake(true)
        throw new Error('Please select your available equipment (or choose "None").')
      }

      const weight =
        formData.weightKg.trim().length > 0
          ? Number(formData.weightKg.trim())
          : undefined

      if (typeof weight === 'number' && (!Number.isFinite(weight) || weight <= 0)) {
        setFormMistake(true)
        throw new Error('Please enter a valid weight in kg (or leave it blank).')
      }

      const response = await csrfFetch('/api/planner/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: formData.goal,
          experienceLevel: formData.experienceLevel,
          daysPerWeek: formData.daysPerWeek,
          preferredLocation: formData.preferredLocation,
          weight,
          equipment: formData.equipment,
          medicalConditions: formData.medicalConditions,
          duration: formData.duration,
        }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => null) as any
        const details = typeof data?.details === 'string' ? data.details : ''

        if (response.status === 429 && details.toLowerCase().includes('insufficient_quota')) {
          throw new Error(
            'AI planning is temporarily unavailable (provider quota exceeded). Please try again later or use the Custom Planner.'
          )
        }

        // `message` is the sentence written for people (for example the monthly limit and when it resets).
        throw new Error(details || data?.message || data?.error || 'Failed to generate plan')
      }

      const data = await response.json()
      // One plan used; the planner page's remaining count reads the shared cache (PERF-03).
      void queryClient.invalidateQueries({ queryKey: AI_QUOTAS_KEY })

      setGeneratedPlan(data.plan || null)
      setPlanMeta({
        progressionStrategy: data.aiDetails?.progressionStrategy,
        deloadWeek: data.aiDetails?.deloadWeek,
        tips: Array.isArray(data.aiDetails?.tips) ? data.aiDetails.tips : undefined,
      })
      setSavedPlanId(data.plan?.id || null)
    } catch (err: any) {
      setError(err.message || 'Failed to generate workout plan')
    } finally {
      setLoading(false)
    }
  }

  const toggleEquipment = (equipment: string) => {
    setFormData(prev => ({
      ...prev,
      equipment: prev.equipment.includes(equipment)
        ? prev.equipment.filter(e => e !== equipment)
        : equipment === 'none'
          ? ['none']
          : [...prev.equipment.filter(e => e !== 'none'), equipment]
    }))
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="bg-surface rounded-lg shadow-lg p-8">
        <h2 className="text-3xl font-bold text-fg mb-2">AI Workout Planner</h2>
        <p className="text-muted mb-8">
          Generate a personalized workout plan using AI based on your goals and preferences
        </p>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Goal Selection */}
          <div>
            <label htmlFor="planner-goal" className="block text-sm font-medium text-fg mb-2">
              Primary Goal
            </label>
            <select
              id="planner-goal"
              value={formData.goal}
              onChange={(e) => setFormData({ ...formData, goal: e.target.value })}
              className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg placeholder:text-muted"
            >
              {goals.map(goal => (
                <option key={goal.value} value={goal.value}>{goal.label}</option>
              ))}
            </select>
          </div>

          {/* Experience Level */}
          <div>
            <label className="block text-sm font-medium text-fg mb-2">
              Experience Level
            </label>
            <div className="grid grid-cols-3 gap-3">
              {['beginner', 'intermediate', 'advanced'].map(level => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setFormData({ ...formData, experienceLevel: level })}
                  className={`px-4 py-2 rounded-lg border-2 transition-colors ${
                    formData.experienceLevel === level
                      ? 'border-action-fill bg-action-fill/10 text-action'
                      : 'border-line bg-surface text-fg hover:border-border-strong'
                  }`}
                >
                  {level.charAt(0).toUpperCase() + level.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Days Per Week */}
          <div>
            <label htmlFor="planner-days" className="block text-sm font-medium text-fg mb-2">
              Days Per Week: {formData.daysPerWeek}
            </label>
            <input
              id="planner-days"
              type="range"
              min="1"
              max="7"
              value={formData.daysPerWeek}
              onChange={(e) => setFormData({ ...formData, daysPerWeek: parseInt(e.target.value) })}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted mt-1">
              <span>1 day</span>
              <span>7 days</span>
            </div>
          </div>

          {/* Session Duration */}
          <div>
            <label htmlFor="planner-duration" className="block text-sm font-medium text-fg mb-2">
              Session Duration: {formData.duration} minutes
            </label>
            <input
              id="planner-duration"
              type="range"
              min="20"
              max="120"
              step="10"
              value={formData.duration}
              onChange={(e) => setFormData({ ...formData, duration: parseInt(e.target.value) })}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted mt-1">
              <span>20 min</span>
              <span>120 min</span>
            </div>
          </div>

          {/* Workout Location */}
          <div>
            <label className="block text-sm font-medium text-fg mb-2">
              Workout Location
            </label>
            <div className="grid grid-cols-3 gap-3">
              {(['home', 'gym', 'both'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setFormData({ ...formData, preferredLocation: loc })}
                  className={`px-4 py-2 rounded-lg border-2 transition-colors ${
                    formData.preferredLocation === loc
                      ? 'border-action-fill bg-action-fill/10 text-action'
                      : 'border-line bg-surface text-fg hover:border-border-strong'
                  }`}
                >
                  {loc === 'home' ? 'Home' : loc === 'gym' ? 'Gym' : 'Both'}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted mt-2">
              Used to filter exercises (home vs gym) so the plan matches your setup.
            </p>
          </div>

          {/* Weight (Optional) */}
          <div>
            <label className="block text-sm font-medium text-fg mb-2">
              Weight (kg) <span className="text-muted font-normal">(optional)</span>
            </label>
            <input
              type="number"
              step="0.1"
              inputMode="decimal"
              min={20}
              max={400}
              value={formData.weightKg}
              onChange={(e) => setFormData({ ...formData, weightKg: e.target.value })}
              placeholder="e.g., 72"
              className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg placeholder:text-muted"
            />
          </div>

          {/* Equipment */}
          <div>
            <label className="block text-sm font-medium text-fg mb-2">
              Available Equipment
            </label>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
              {equipmentOptions.map(equipment => (
                <button
                  key={equipment}
                  type="button"
                  onClick={() => toggleEquipment(equipment)}
                  className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                    formData.equipment.includes(equipment)
                      ? 'border-action-fill bg-action-fill/10 text-action'
                      : 'border-line bg-surface text-fg hover:border-border-strong'
                  }`}
                >
                  {equipment.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                </button>
              ))}
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full px-6 py-3 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-lg"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <div className="w-5 h-5 border-2 border-line border-t-transparent rounded-full animate-spin"></div>
                Generating Your Plan...
              </span>
            ) : (
              'Generate AI Workout Plan'
            )}
          </button>
        </form>

        {/* Error Message */}
        {error && (
          <div className="mt-6 p-4 bg-danger/10 border border-danger/50 rounded-lg">
            <p className="text-danger">{error}</p>
            {!formMistake && (
              <div className="mt-3">
                <Link href="/planner/unified?mode=custom" className="text-sm font-semibold text-action hover:underline">
                  Switch to Custom Planner →
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Generated Plan */}
        {generatedPlan && (
          <div className="mt-8 border-t pt-8">
            <h2 className="text-2xl font-bold text-fg mb-4">{generatedPlan.name}</h2>
            {generatedPlan.description ? (
              <p className="text-muted mb-6">{generatedPlan.description}</p>
            ) : null}

            {/* Weekly Structure */}
            <div className="space-y-6">
              {generatedPlan.planData?.weeks?.[0]?.days?.map((day, idx) => (
                <div key={idx} className="bg-raised rounded-lg p-6">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="text-lg font-bold text-fg">{day.dayName}</h3>
                      {day.focusMuscles && day.focusMuscles.length > 0 ? (
                        <p className="text-sm text-muted">{day.focusMuscles.join(', ')}</p>
                      ) : null}
                    </div>
                    <span className="text-sm text-muted">{day.exercises.length} exercises</span>
                  </div>

                  <div className="space-y-3">
                    {day.exercises.map((exercise, exIdx) => (
                      <div key={exIdx} className="bg-surface rounded p-4 border border-line hover:border-action-fill transition-colors group">
                        <div className="flex justify-between items-start mb-2">
                          {exercise.exerciseSlug ? (
                            <Link
                              href={`/exercises/${exercise.exerciseSlug}`}
                              className="font-semibold text-action hover:text-action cursor-pointer group-hover:underline"
                            >
                              {exercise.exerciseName || 'Exercise'} →
                            </Link>
                          ) : (
                            <span className="font-semibold text-fg">{exercise.exerciseName || 'Exercise'}</span>
                          )}
                          <span className="text-sm text-muted">{exercise.restSeconds}s</span>
                        </div>
                        <p className="text-sm text-fg mb-1">
                          {exercise.sets} sets × {exercise.reps} reps
                        </p>
                        {exercise.notes && (
                          <p className="text-xs text-muted italic">{exercise.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Progression Strategy */}
            {planMeta?.progressionStrategy && (
              <div className="mt-6 p-4 bg-info/10 border border-info/40 rounded-lg">
                <h3 className="font-semibold text-info mb-2">Progression Strategy</h3>
                <div className="prose prose-sm max-w-none text-info">
                  <Markdown>{planMeta.progressionStrategy}</Markdown>
                </div>
              </div>
            )}

            {/* Deload Week */}
            {planMeta?.deloadWeek && (
              <div className="mt-4 p-4 bg-caution/10 border border-caution/50 rounded-lg">
                <h3 className="font-semibold text-caution mb-2">Deload Week</h3>
                <p className="text-sm text-caution">{planMeta.deloadWeek}</p>
              </div>
            )}

            {/* Tips */}
            {planMeta?.tips && planMeta.tips.length > 0 && (
              <div className="mt-4 p-4 bg-success/10 border border-success/50 rounded-lg">
                <h3 className="font-semibold text-success mb-2">Pro Tips</h3>
                <ul className="list-disc list-inside text-sm text-success space-y-1">
                  {planMeta.tips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Save Button */}
            <div className="mt-6 flex gap-3">
              <button
                onClick={async () => {
                  if (!savedPlanId) return
                  try {
                    setActivating(true)
                    const res = await csrfFetch(`/api/planner/plans/${savedPlanId}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ isActive: true }),
                    })
                    if (!res.ok) {
                      const data = await res.json().catch(() => null)
                      throw new Error(data?.error || 'Failed to activate plan')
                    }
                    router.push('/today')
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : 'Failed to activate plan')
                  } finally {
                    setActivating(false)
                  }
                }}
                disabled={!savedPlanId || activating}
                className="flex-1 px-6 py-3 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90 transition-colors font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {activating ? 'Activating…' : 'Activate & Start Today'}
              </button>
              <button
                onClick={() => {
                  setGeneratedPlan(null)
                  setPlanMeta(null)
                  setSavedPlanId(null)
                }}
                className="px-6 py-3 bg-raised text-fg rounded-lg hover:bg-line transition-colors font-semibold"
              >
                Generate New Plan
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
