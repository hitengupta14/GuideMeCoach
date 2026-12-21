import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { csrfFetch } from '@/lib/csrf-client'

export interface WorkoutSession {
  id: string
  dayName: string
  duration: number
  energyLevel?: number
  difficulty?: string
  completedAt: Date
  notes?: string
  exerciseCount: number
}

export interface PerformanceData {
  logs: Array<{
    id: string
    completedSets?: number
    completedReps?: string
    weight?: number
    rpe?: number
    performedAt: Date
    notes?: string
  }>
  stats: {
    totalSessions: number
    maxWeight: number
    avgWeight: number
    recentMaxWeight: number
  }
}

export interface StreakData {
  currentStreak: number
  maxStreak: number
  totalWorkouts: number
  weeklyData: Array<{
    week: number
    workouts: number
    date: string
  }>
  allDates: string[]
}

export interface MeasurementsData {
  current: {
    height?: number
    weight?: number
    targetWeight?: number
    age?: number
    gender?: string
  }
  bmi?: string | number
  weightProgress: {
    startWeight?: number
    currentWeight?: number
    targetWeight?: number
    totalToLose?: number
    progress?: string | number
  }
  history: Array<{ date: string; weight: number }>
  smoothed?: Array<{ date: string; weight: number }>
}

export type PersonalRecord = {
  exerciseId: string
  exerciseName: string
  e1rm: number
  weight: number
  reps: number
  achievedAt: string
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: 'include' })
  if (!res.ok) throw new Error('Request failed')
  return res.json()
}

/*
 * One query per panel (UX-07): a failing endpoint shows an error in its own panel and the
 * rest of the Progress page still loads.
 */
export const useWorkoutHistory = () =>
  useQuery({
    queryKey: ['analytics', 'history'],
    queryFn: async () => (await getJson<{ sessions: WorkoutSession[] }>('/api/analytics/workout-history?limit=30')).sessions ?? [],
  })

export const useStreak = () =>
  useQuery({ queryKey: ['analytics', 'streak'], queryFn: () => getJson<StreakData>('/api/analytics/streak') })

export const useMeasurements = () =>
  useQuery({ queryKey: ['analytics', 'measurements'], queryFn: () => getJson<MeasurementsData>('/api/analytics/measurements') })

export const usePersonalRecords = () =>
  useQuery({
    queryKey: ['analytics', 'prs'],
    queryFn: async () => (await getJson<{ prs?: PersonalRecord[] }>('/api/analytics/prs')).prs ?? [],
  })

export const useVolume = () =>
  useQuery({
    queryKey: ['analytics', 'volume'],
    queryFn: () => getJson<{ weeks?: string[]; data?: Array<{ muscle: string; weeklyVolume: number[] }> }>('/api/analytics/volume'),
  })

export const useMonthlySummary = () =>
  useQuery({ queryKey: ['analytics', 'monthly'], queryFn: () => getJson<Record<string, any>>('/api/analytics/monthly-summary') })

export const useStrengthTrend = (exerciseId: string | undefined) =>
  useQuery({
    queryKey: ['analytics', 'e1rm', exerciseId],
    enabled: Boolean(exerciseId),
    queryFn: async () =>
      (await getJson<{ series?: Array<{ date: string; e1rm: number }> }>(
        `/api/analytics/e1rm?exerciseId=${encodeURIComponent(exerciseId!)}&days=180`
      )).series ?? [],
  })

export function useUpdateMeasurements() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: Partial<MeasurementsData['current']>) => {
      const res = await csrfFetch('/api/analytics/measurements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) throw new Error('Request failed')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['analytics', 'measurements'] }),
  })
}
