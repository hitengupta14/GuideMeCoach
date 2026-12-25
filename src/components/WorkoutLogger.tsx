'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeftRight, CloudOff, RefreshCw, Timer } from 'lucide-react'
import { csrfFetch } from '@/lib/csrf-client'
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus'
import { useNavFocus } from '@/components/nav/focus'
import { cn } from '@/lib/cn'
import { Button, Dialog, ErrorState, Field, Notice, Skeleton, StatusPill, TextInput, useConfirm } from '@/components/ui'

const QUEUE_KEY = 'workoutSyncQueue:v1'
const LOCAL_SUMMARY_KEY_PREFIX = 'workoutLocalSummary:v1:'

interface PlannedExercise {
  exerciseName: string
  exerciseId: string
  sets: number
  reps: string
  restSeconds?: number
}

interface WorkoutLoggerProps {
  planExercises: PlannedExercise[]
  dayName?: string
  planId?: string
  /** Called after the person discards the workout, so the page can go back to choosing. */
  onDiscarded?: () => void
}

type SetEntry = {
  setNumber: number
  isWarmup: boolean
  reps: string
  weight: string
  rpe: string
  notes: string
  saved: boolean
  pending: boolean
  saving: boolean
}

function formatSeconds(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function WorkoutLogger({ planExercises, dayName, planId, onDiscarded }: WorkoutLoggerProps) {
  const router = useRouter()
  const confirm = useConfirm()
  const { isPremium } = useSubscriptionStatus()
  // Navigation steps aside while a workout is open, so a stray tap cannot leave it.
  useNavFocus(true)
  const [setError, setSetError] = useState<{ index: number; message: string } | null>(null)
  const [swapError, setSwapError] = useState<string | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  // Sets brought back when an unfinished workout is carried on, for the note at the top.
  const [resumedSets, setResumedSets] = useState(0)
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0)
  const [sessionStartTime] = useState(() => new Date())
  // Elapsed time on screen; ticks so it stays current while the user is between sets.
  const [now, setNow] = useState(() => sessionStartTime.getTime())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  type QueuedRequest = {
    id: string
    url: string
    method: 'POST' | 'PUT'
    body: any
    createdAt: number
  }

  const [isOnline, setIsOnline] = useState(true)
  const [pendingSyncCount, setPendingSyncCount] = useState(0)
  const [finishingWorkout, setFinishingWorkout] = useState(false)

  type LocalSummarySet = {
    setNumber: number
    isWarmup: boolean
    completedReps: number
    weight?: number
    rpe?: number
    notes?: string
  }

  type LocalSummaryExercise = {
    exerciseId: string
    exerciseName: string
    plannedSets: number
    plannedReps: string
    sets: LocalSummarySet[]
  }

  type LocalSummary = {
    sessionId: string
    dayName: string
    planId?: string
    duration: number
    completedAt: string
    exercises: LocalSummaryExercise[]
  }

  const [workoutExercises, setWorkoutExercises] = useState<PlannedExercise[]>(planExercises)
  const [swapOpen, setSwapOpen] = useState(false)
  const [swapLoading, setSwapLoading] = useState(false)
  const [swapOptions, setSwapOptions] = useState<
    Array<{
      type: string
      alternativeId: string
      name: string
      slug: string
      difficulty: string
      equipment: string[]
      location: string
    }>
  >([])

  const [exerciseSets, setExerciseSets] = useState<SetEntry[][]>(() =>
    planExercises.map((ex) =>
      Array.from({ length: Math.max(1, ex.sets) }, (_, i) => ({
        setNumber: i + 1,
        isWarmup: false,
        reps: '',
        weight: '',
        rpe: '',
        notes: '',
        saved: false,
        pending: false,
        saving: false,
      }))
    )
  )

  const [restRemaining, setRestRemaining] = useState<number | null>(null)
  const [restRunning, setRestRunning] = useState(false)

  const [suggestions, setSuggestions] = useState<any | null>(null)
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [workingWeights, setWorkingWeights] = useState<string[]>(() => planExercises.map(() => ''))

  const readQueue = useCallback((): QueuedRequest[] => {
    try {
      const raw = localStorage.getItem(QUEUE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as QueuedRequest[]) : []
    } catch {
      return []
    }
  }, [])

  const writeQueue = useCallback((queue: QueuedRequest[]) => {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
      setPendingSyncCount(queue.length)
    } catch {
      // If storage fails, we still allow the workout to continue, but sync may be lost.
    }
  }, [])

  const enqueueRequest = useCallback((url: string, method: QueuedRequest['method'], body: any) => {
    const q = readQueue()
    q.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      url,
      method,
      body,
      createdAt: Date.now(),
    })
    writeQueue(q)
  }, [readQueue, writeQueue])

  const markSetPendingByPayload = (payload: { exerciseId: string; isWarmup?: boolean; setNumber: number }) => {
    setExerciseSets((prev) => {
      const exIdx = workoutExercises.findIndex((e) => e.exerciseId === payload.exerciseId)
      if (exIdx === -1) return prev
      const next = prev.map((arr) => arr.slice())
      const sets = next[exIdx]?.slice() || []
      const idx = sets.findIndex((s) => s.setNumber === payload.setNumber && s.isWarmup === Boolean(payload.isWarmup))
      if (idx === -1) return prev
      sets[idx] = { ...sets[idx], pending: true, saved: false, saving: false }
      next[exIdx] = sets
      return next
    })
  }

  const markSetSyncedByPayload = (payload: { exerciseId: string; isWarmup?: boolean; setNumber: number }) => {
    setExerciseSets((prev) => {
      const exIdx = workoutExercises.findIndex((e) => e.exerciseId === payload.exerciseId)
      if (exIdx === -1) return prev
      const next = prev.map((arr) => arr.slice())
      const sets = next[exIdx]?.slice() || []
      const idx = sets.findIndex((s) => s.setNumber === payload.setNumber && s.isWarmup === Boolean(payload.isWarmup))
      if (idx === -1) return prev
      sets[idx] = { ...sets[idx], pending: false, saved: true, saving: false }
      next[exIdx] = sets
      return next
    })
  }

  const flushQueue = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    const q = readQueue()
    if (q.length === 0) {
      setPendingSyncCount(0)
      return
    }

    const remaining: QueuedRequest[] = []

    for (const item of q) {
      try {
        const res = await csrfFetch(item.url, {
          method: item.method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item.body),
        })
        if (!res.ok) {
          remaining.push(item)
          continue
        }

        // If we successfully synced a set, reflect that in the UI.
        if (item.url === '/api/workouts/sets' && item.method === 'POST') {
          const { exerciseId, isWarmup, setNumber } = item.body || {}
          if (exerciseId && typeof setNumber === 'number') {
            markSetSyncedByPayload({ exerciseId, isWarmup, setNumber })
          }
        }
      } catch {
        remaining.push(item)
      }
    }

    writeQueue(remaining)
  }

  const writeLocalSummary = (summary: LocalSummary) => {
    try {
      localStorage.setItem(
        `${LOCAL_SUMMARY_KEY_PREFIX}${summary.sessionId}`,
        JSON.stringify(summary)
      )
    } catch {
      // Best-effort only; workout should still be usable without offline summary.
    }
  }

  const buildLocalSummary = (duration: number, completedAtIso: string): LocalSummary => {
    const exercises: LocalSummaryExercise[] = workoutExercises.map((ex, idx) => {
      const sets = (exerciseSets[idx] || [])
        .filter((s) => (s.saved || s.pending) && !Number.isNaN(Number(s.reps)))
        .map((s) => {
          const reps = Math.max(0, Math.round(Number(s.reps)))
          const weightRaw = s.weight === '' ? undefined : Number(s.weight)
          const rpeRaw = s.rpe === '' ? undefined : Number(s.rpe)

          return {
            setNumber: s.setNumber,
            isWarmup: s.isWarmup,
            completedReps: reps,
            weight: Number.isFinite(weightRaw) ? weightRaw : undefined,
            rpe: Number.isFinite(rpeRaw) ? rpeRaw : undefined,
            notes: s.notes ? String(s.notes).slice(0, 2000) : undefined,
          } satisfies LocalSummarySet
        })

      return {
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        plannedSets: ex.sets,
        plannedReps: ex.reps,
        sets,
      }
    })

    return {
      sessionId: sessionId || '',
      dayName: dayName || 'Workout',
      planId: planId || undefined,
      duration,
      completedAt: completedAtIso,
      exercises,
    }
  }

  // Re-initialize sets if the plan exercises change (e.g., coming from a different plan day).
  useEffect(() => {
    setWorkoutExercises(planExercises)
    setWorkingWeights(planExercises.map(() => ''))
    setExerciseSets(
      planExercises.map((ex) =>
        Array.from({ length: Math.max(1, ex.sets) }, (_, i) => ({
          setNumber: i + 1,
          isWarmup: false,
          reps: '',
          weight: '',
          rpe: '',
          notes: '',
          saved: false,
          pending: false,
          saving: false,
        }))
      )
    )
    setCurrentExerciseIndex(0)
  }, [planExercises])

  useEffect(() => {
    // Puts the sets already saved in a carried-on workout back into the form.
    const restoreSavedSets = async (id: string) => {
      const res = await fetch(`/api/workouts/sets?sessionId=${encodeURIComponent(id)}`, { credentials: 'include' }).catch(() => null)
      const rows: Array<{ exerciseId: string; isWarmup: boolean; setNumber: number; completedReps: number | null; weight: number | null; rpe: number | null; notes: string | null }> =
        res?.ok ? await res.json().catch(() => []) : []
      const working = rows.filter((r) => !r.isWarmup)
      if (working.length === 0) return
      setExerciseSets((prev) => {
        const next = prev.map((sets, exIndex) => {
          const exerciseId = planExercises[exIndex]?.exerciseId
          const saved = working.filter((r) => r.exerciseId === exerciseId)
          if (saved.length === 0) return sets
          const copy = [...sets]
          for (const r of saved) {
            const i = r.setNumber - 1
            while (copy.length <= i) copy.push({ setNumber: copy.length + 1, isWarmup: false, reps: '', weight: '', rpe: '', notes: '', saved: false, pending: false, saving: false })
            copy[i] = {
              ...copy[i],
              reps: r.completedReps != null ? String(r.completedReps) : '',
              weight: r.weight != null ? String(r.weight) : '',
              rpe: r.rpe != null ? String(r.rpe) : '',
              notes: r.notes ?? '',
              saved: true,
            }
          }
          return copy
        })
        return next
      })
      setResumedSets(working.length)
      // Carry on at the first exercise that still has sets to do.
      const firstOpen = planExercises.findIndex(
        (ex) => working.filter((r) => r.exerciseId === ex.exerciseId).length < Math.max(1, ex.sets)
      )
      if (firstOpen > 0) setCurrentExerciseIndex(firstOpen)
    }

    // Start a session, or carry on today's unfinished one for this day
    const startSession = async () => {
      const body = {
        dayName: dayName || 'Workout',
        planId: planId || undefined,
      }

      const createOfflineSession = () => {
        const id =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`

        setSessionError(null)
        setSessionId(id)
        enqueueRequest('/api/workouts/sessions', 'POST', { id, ...body })
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        createOfflineSession()
        return
      }

      try {
        const response = await csrfFetch('/api/workouts/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        const data = await response.json().catch(() => null)
        if (!response.ok) {
          setSessionError(data?.error || 'Failed to start session')
          return
        }
        setSessionError(null)
        setSessionId(data.id)
        if (data.resumed) await restoreSavedSets(data.id)
      } catch (error) {
        // If we can’t reach the server, allow the workout to proceed and sync later.
        console.warn('Error starting session (falling back to offline mode):', error)
        createOfflineSession()
      }
    }

    startSession()
  }, [dayName, planId, enqueueRequest, planExercises])

  // Offline/online tracking + best-effort background sync
  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
    setPendingSyncCount(readQueue().length)

    const handleOnline = () => {
      setIsOnline(true)
      flushQueue()
    }
    const handleOffline = () => {
      setIsOnline(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    // Try an initial flush when the user opens the logger.
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      flushQueue()
    }

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Rest timer
  useEffect(() => {
    if (!restRunning || restRemaining === null) return
    if (restRemaining <= 0) {
      setRestRunning(false)
      return
    }

    const interval = setInterval(() => {
      setRestRemaining((prev) => {
        if (prev === null) return null
        return prev <= 1 ? 0 : prev - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [restRunning, restRemaining])

  useEffect(() => {
    if (restRunning && restRemaining === 0) {
      setRestRunning(false)
    }
  }, [restRunning, restRemaining])

  const currentExercise = workoutExercises[currentExerciseIndex]
  const currentSets = exerciseSets[currentExerciseIndex] || []
  const warmupSets = currentSets.filter((s) => s.isWarmup)
  const workingSetsOnly = currentSets.filter((s) => !s.isWarmup)
  const isSetDone = (s: SetEntry) => s.saved || s.pending
  const allWorkingSetsDone = workingSetsOnly.length > 0 && workingSetsOnly.every(isSetDone)
  const restTargetSeconds = currentExercise?.restSeconds ?? 90
  const workingWeight = workingWeights[currentExerciseIndex] || ''

  const warmupSuggestions = useMemo(() => {
    const w = Number(workingWeight)
    if (!Number.isFinite(w) || w <= 0) return []

    const roundTo = (value: number, inc: number) => {
      if (!Number.isFinite(value) || value <= 0) return 0
      return Math.max(0, Math.round(value / inc) * inc)
    }

    const inc = w >= 20 ? 2.5 : 1
    return [
      { setNumber: 1, reps: 8, weight: roundTo(w * 0.4, inc) },
      { setNumber: 2, reps: 5, weight: roundTo(w * 0.6, inc) },
      { setNumber: 3, reps: 3, weight: roundTo(w * 0.8, inc) },
    ].filter((s) => s.weight > 0)
  }, [workingWeight])

  const addWarmupSets = async () => {
    if (!warmupSuggestions.length) return
    if (currentSets.some((s) => s.isWarmup)) {
      const ok = await confirm({ title: 'Replace your warm-up sets?', body: 'The warm-up sets for this exercise are replaced with the suggested ones.', confirmLabel: 'Replace warm-up sets' })
      if (!ok) return
    }
    setExerciseSets((prev) => {
      const next = prev.map((arr) => arr.slice())
      const existing = next[currentExerciseIndex] || []

      const working = existing.filter((s) => !s.isWarmup)
      const warmups: SetEntry[] = warmupSuggestions.map((s) => ({
        setNumber: s.setNumber,
        isWarmup: true,
        reps: String(s.reps),
        weight: String(s.weight),
        rpe: '',
        notes: 'Warm-up',
        saved: false,
        pending: false,
        saving: false,
      }))

      next[currentExerciseIndex] = [...warmups, ...working]
      return next
    })
  }

  const updateSet = (
    setIdx: number,
    field: keyof Omit<SetEntry, 'setNumber' | 'isWarmup' | 'saved' | 'pending' | 'saving'>,
    value: string
  ) => {
    setExerciseSets((prev) => {
      const next = prev.map((arr) => arr.slice())
      const exSets = next[currentExerciseIndex]?.slice() || []
      const entry = { ...exSets[setIdx] }
      ;(entry as any)[field] = value
      exSets[setIdx] = entry
      next[currentExerciseIndex] = exSets
      return next
    })
  }

  const markSaving = (setIdx: number, saving: boolean) => {
    setExerciseSets((prev) => {
      const next = prev.map((arr) => arr.slice())
      const exSets = next[currentExerciseIndex]?.slice() || []
      exSets[setIdx] = { ...exSets[setIdx], saving }
      next[currentExerciseIndex] = exSets
      return next
    })
  }

  const markSaved = (setIdx: number) => {
    setExerciseSets((prev) => {
      const next = prev.map((arr) => arr.slice())
      const exSets = next[currentExerciseIndex]?.slice() || []
      exSets[setIdx] = { ...exSets[setIdx], saved: true, pending: false, saving: false }
      next[currentExerciseIndex] = exSets
      return next
    })
  }

  const saveSet = async (setIdx: number) => {
    if (!sessionId) return
    const set = currentSets[setIdx]
    if (!set) return

    const repsNum = Number(set.reps)
    if (set.reps.trim() === '' || !Number.isFinite(repsNum) || repsNum < 0) {
      setSetError({ index: setIdx, message: 'Enter the reps you did, as a number.' })
      return
    }

    const weightNum = set.weight === '' ? undefined : Number(set.weight)
    if (set.weight !== '' && (!Number.isFinite(weightNum) || (weightNum as number) < 0)) {
      setSetError({ index: setIdx, message: 'Enter the weight as a number of kg, or leave it empty.' })
      return
    }

    const rpeNum = set.rpe === '' ? undefined : Number(set.rpe)
    if (set.rpe !== '' && (!Number.isFinite(rpeNum) || (rpeNum as number) < 1 || (rpeNum as number) > 10)) {
      setSetError({ index: setIdx, message: 'Effort (RPE) is a number from 1 to 10, or leave it empty.' })
      return
    }
    setSetError(null)

    const payload = {
      sessionId,
      exerciseId: currentExercise.exerciseId,
      isWarmup: set.isWarmup,
      setNumber: set.setNumber,
      completedReps: repsNum,
      weight: weightNum,
      rpe: rpeNum,
      notes: set.notes || undefined,
    }

    const startRestTimer = () => {
      const restSeconds = set.isWarmup ? Math.min(60, restTargetSeconds) : restTargetSeconds
      setRestRemaining(restSeconds)
      setRestRunning(true)
    }

    const queueAndContinue = () => {
      enqueueRequest('/api/workouts/sets', 'POST', payload)
      markSetPendingByPayload({
        exerciseId: currentExercise.exerciseId,
        isWarmup: set.isWarmup,
        setNumber: set.setNumber,
      })
      startRestTimer()
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      queueAndContinue()
      return
    }

    try {
      markSaving(setIdx, true)
      const res = await csrfFetch('/api/workouts/sets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Failed to save set')

      markSaved(setIdx)
      startRestTimer()
    } catch (e) {
      console.error('Failed to save set', e)
      // If we lost connectivity mid-set, queue it and keep moving.
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        queueAndContinue()
        return
      }
      if (e instanceof TypeError) {
        queueAndContinue()
        return
      }

      setSetError({ index: setIdx, message: 'This set was not saved. Check the numbers and try again.' })
      markSaving(setIdx, false)
    }
  }

  const aggregateAndSaveExerciseLog = async () => {
    if (!sessionId) return

    const savedSets = currentSets.filter((s) => (s.saved || s.pending) && !s.isWarmup)
    if (savedSets.length === 0) return

    const repsList = savedSets
      .map((s) => Number(s.reps))
      .filter((n) => Number.isFinite(n))
      .map((n) => String(Math.round(n)))
      .join(',')

    const weights = savedSets
      .map((s) => Number(s.weight))
      .filter((n) => Number.isFinite(n))

    const rpes = savedSets
      .map((s) => Number(s.rpe))
      .filter((n) => Number.isFinite(n))

    const weight = weights.length > 0 ? Math.max(...weights) : undefined
    const rpe = rpes.length > 0 ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 2) / 2 : undefined
    const notes = savedSets.map((s) => s.notes).filter(Boolean).join('\n').slice(0, 2000) || undefined

    const payload = {
      sessionId,
      exerciseId: currentExercise.exerciseId,
      plannedSets: currentExercise.sets,
      completedSets: savedSets.length,
      plannedReps: currentExercise.reps,
      completedReps: repsList || undefined,
      weight,
      rpe,
      notes,
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueRequest('/api/workouts/logs', 'POST', payload)
      return
    }

    try {
      const res = await csrfFetch('/api/workouts/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        // We still keep the workout moving — this is an aggregated convenience write.
        enqueueRequest('/api/workouts/logs', 'POST', payload)
      }
    } catch (e) {
      enqueueRequest('/api/workouts/logs', 'POST', payload)
    }
  }

  const finishExercise = async () => {
    if (!sessionId) return
    const anyDone = currentSets.some((s) => (s.saved || s.pending) && !s.isWarmup)
    if (!anyDone) {
      const ok = await confirm({ title: 'Skip this exercise?', body: 'No sets are saved for it.', confirmLabel: 'Skip exercise' })
      if (!ok) return
    }

    try {
      await aggregateAndSaveExerciseLog()
    } catch (e) {
      console.error('Failed to save exercise log', e)
    }

    setRestRunning(false)
    setRestRemaining(null)
    setSuggestions(null)

    if (currentExerciseIndex < workoutExercises.length - 1) {
      setCurrentExerciseIndex((i) => i + 1)
    } else {
      await finishWorkout()
    }
  }

  const discardWorkout = async () => {
    if (!sessionId) return
    const ok = await confirm({
      title: 'Discard this workout?',
      body: 'It will not count toward your streak or progress. Sets already saved stay in your history.',
      confirmLabel: 'Discard workout',
      danger: true,
    })
    if (!ok) return
    setDiscarding(true)
    const url = `/api/workouts/sessions/${sessionId}`
    const payload = { status: 'abandoned' }
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueRequest(url, 'PUT', payload)
      } else {
        await flushQueue()
        const res = await csrfFetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        if (!res.ok) enqueueRequest(url, 'PUT', payload)
      }
    } catch {
      enqueueRequest(url, 'PUT', payload)
    } finally {
      setDiscarding(false)
    }
    if (onDiscarded) onDiscarded()
    else router.push('/workouts')
  }

  const finishWorkout = async () => {
    if (!sessionId || finishingWorkout) return

    const duration = Math.round((Date.now() - sessionStartTime.getTime()) / 60000)
    const completedAtIso = new Date().toISOString()

    setFinishingWorkout(true)
    writeLocalSummary(buildLocalSummary(duration, completedAtIso))

    const finishUrl = `/api/workouts/sessions/${sessionId}`
    const payload = {
      duration,
      completedAt: completedAtIso,
    }

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueRequest(finishUrl, 'PUT', payload)
        router.push(`/workouts/summary/${sessionId}?offline=1`)
        return
      }

      // Ensure any offline-created session gets created before we attempt to finish it.
      await flushQueue()

      const res = await csrfFetch(finishUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        // If the server rejects this right now (e.g. session not created yet), enqueue for later.
        enqueueRequest(finishUrl, 'PUT', payload)
      }

      await flushQueue()
      const remaining = readQueue().length
      router.push(`/workouts/summary/${sessionId}${remaining > 0 ? '?offline=1' : ''}`)
    } catch (error) {
      console.error('Error finishing workout:', error)
      enqueueRequest(finishUrl, 'PUT', payload)
      router.push(`/workouts/summary/${sessionId}?offline=1`)
    } finally {
      setFinishingWorkout(false)
    }
  }

  const getLastExercises = (): string[] => {
    const start = Math.max(0, currentExerciseIndex - 2)
    return workoutExercises.slice(start, currentExerciseIndex + 1).map((e) => e.exerciseName)
  }

  const openSwap = async () => {
    if (!currentExercise) return
    try {
      setSwapOpen(true)
      setSwapLoading(true)
      setSwapError(null)
      setSwapOptions([])

      const res = await fetch(`/api/workouts/swap-options?exerciseId=${encodeURIComponent(currentExercise.exerciseId)}`, {
        credentials: 'include',
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Failed to load alternatives')

      const options = Array.isArray(data?.options) ? data.options : []
      setSwapOptions(options)
    } catch (e) {
      setSwapError(e instanceof Error ? e.message : 'Alternatives could not be loaded.')
    } finally {
      setSwapLoading(false)
    }
  }

  const applySwap = (alt: { alternativeId: string; name: string }) => {
    setWorkoutExercises((prev) => {
      const next = prev.slice()
      const cur = next[currentExerciseIndex]
      if (!cur) return prev
      next[currentExerciseIndex] = {
        ...cur,
        exerciseId: alt.alternativeId,
        exerciseName: alt.name,
      }
      return next
    })

    // Reset sets for the swapped exercise.
    setExerciseSets((prev) => {
      const next = prev.map((arr) => arr.slice())
      const plannedSets = Math.max(1, workoutExercises[currentExerciseIndex]?.sets || 1)
      next[currentExerciseIndex] = Array.from({ length: plannedSets }, (_, i) => ({
        setNumber: i + 1,
        isWarmup: false,
        reps: '',
        weight: '',
        rpe: '',
        notes: '',
        saved: false,
        pending: false,
        saving: false,
      }))
      return next
    })

    setSuggestions(null)
    setSwapOpen(false)
  }

  const fetchNextSuggestions = async () => {
    try {
      setSuggestLoading(true)
      setSuggestions(null)
      const response = await csrfFetch('/api/exercises/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lastExercises: getLastExercises(),
          sessionId,
        }),
      })
      if (response.ok) {
        const data = await response.json()
        setSuggestions(data)
      }
    } catch (err) {
      console.error('Failed to fetch suggestions', err)
    } finally {
      setSuggestLoading(false)
    }
  }

  const progressPct = useMemo(() => {
    if (!workoutExercises.length) return 0
    return Math.round(((currentExerciseIndex + 1) / workoutExercises.length) * 100)
  }, [currentExerciseIndex, workoutExercises.length])

  if (sessionError && !sessionId) {
    return (
      <ErrorState title="Your workout could not start" onRetry={() => window.location.reload()}>
        {sessionError}
      </ErrorState>
    )
  }

  if (!sessionId) {
    return (
      <div className="space-y-3" aria-busy="true">
        <p role="status" className="text-muted">Starting your workout…</p>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    )
  }

  if (!currentExercise) {
    return <Notice tone="info">This workout has no exercises.</Notice>
  }

  const isLastExercise = currentExerciseIndex === workoutExercises.length - 1
  const elapsedMinutes = Math.round((now - sessionStartTime.getTime()) / 60000)

  const renderSet = (set: SetEntry) => {
    const setIdx = currentSets.findIndex((s) => s.isWarmup === set.isWarmup && s.setNumber === set.setNumber)
    const done = set.saved || set.pending
    const label = set.isWarmup ? `Warm-up ${set.setNumber}` : `Set ${set.setNumber}`
    const error = setError?.index === setIdx ? setError.message : null
    return (
      <li
        key={`${set.isWarmup ? 'w' : 's'}-${set.setNumber}`}
        className={cn('rounded-panel border p-4', done ? 'border-success/50 bg-success/5' : 'border-line bg-surface')}
      >
        <fieldset>
          <legend className="mb-3 flex w-full items-center justify-between gap-3">
            <span className="font-display text-base font-bold text-fg">{label}</span>
            {set.pending ? (
              <StatusPill tone="caution">Waiting to sync</StatusPill>
            ) : set.saved ? (
              <StatusPill tone="success">Saved</StatusPill>
            ) : null}
          </legend>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Reps">
              <TextInput
                type="number"
                inputMode="numeric"
                min={0}
                value={set.reps}
                onChange={(e) => updateSet(setIdx, 'reps', e.target.value)}
                aria-invalid={error?.includes('reps') || undefined}
              />
            </Field>
            <Field label="Weight">
              <TextInput
                type="number"
                min={0}
                step={0.5}
                unit="kg"
                value={set.weight}
                onChange={(e) => updateSet(setIdx, 'weight', e.target.value)}
                aria-invalid={error?.includes('weight') || undefined}
              />
            </Field>
            <Field label="Effort, 1–10">
              <TextInput
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                value={set.rpe}
                onChange={(e) => updateSet(setIdx, 'rpe', e.target.value)}
                aria-invalid={error?.includes('RPE') || undefined}
              />
            </Field>
          </div>
          <details className="mt-3 group" open={set.notes !== '' && set.notes !== 'Warm-up' ? true : undefined}>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted hover:text-fg">
              Add a note
            </summary>
            <Field label={`Note for ${label.toLowerCase()}`}>
              <TextInput value={set.notes} onChange={(e) => updateSet(setIdx, 'notes', e.target.value)} />
            </Field>
          </details>
          {error && (
            <Notice tone="danger" live className="mt-3">
              {error}
            </Notice>
          )}
          <Button
            className="mt-3"
            fullWidth
            variant={done ? 'secondary' : 'primary'}
            loading={set.saving}
            onClick={() => saveSet(setIdx)}
          >
            {done ? `Update ${label.toLowerCase()}` : `Save ${label.toLowerCase()}`}
          </Button>
        </fieldset>
      </li>
    )
  }

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-3 text-sm text-muted">
          <span className="tabular">
            Exercise {currentExerciseIndex + 1} of {workoutExercises.length}
          </span>
          <span className="tabular">{elapsedMinutes} min</span>
        </div>
        <div
          role="progressbar"
          aria-label="Workout progress"
          aria-valuemin={0}
          aria-valuemax={workoutExercises.length}
          aria-valuenow={currentExerciseIndex + 1}
          className="h-1.5 w-full overflow-hidden rounded-full bg-raised"
        >
          <div className="h-full rounded-full bg-action-fill transition-all duration-panel" style={{ width: `${progressPct}%` }} />
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-title text-fg">{currentExercise.exerciseName}</h1>
            <p className="tabular mt-1 text-muted">
              {currentExercise.sets} sets of {currentExercise.reps} reps. Rest {restTargetSeconds} s.
            </p>
          </div>
          <Button variant="secondary" onClick={openSwap} icon={<ArrowLeftRight className="h-5 w-5" aria-hidden="true" />}>
            Swap
          </Button>
        </div>
      </header>

      {finishingWorkout && (
        <Notice tone="info" live title="Finishing your workout">
          Saving everything before showing your summary.
        </Notice>
      )}

      {resumedSets > 0 && (
        <Notice tone="info" live>
          Carrying on your unfinished workout: {resumedSets} {resumedSets === 1 ? 'set is' : 'sets are'} already saved.
        </Notice>
      )}

      {(!isOnline || pendingSyncCount > 0) && (
        <div className="flex flex-col gap-3 rounded-panel border border-caution/50 bg-caution/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-caution" aria-hidden="true" />
            <div role="status">
              <p className="font-semibold text-fg">{!isOnline ? 'You are offline' : 'Waiting to sync'}</p>
              <p className="text-sm text-fg">
                {!isOnline
                  ? 'Keep logging. Everything is saved on this device and sent when you are back online.'
                  : `${pendingSyncCount} ${pendingSyncCount === 1 ? 'change is' : 'changes are'} waiting to be sent.`}
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            onClick={() => flushQueue()}
            disabled={!isOnline || pendingSyncCount === 0}
            icon={<RefreshCw className="h-5 w-5" aria-hidden="true" />}
          >
            Sync now
          </Button>
        </div>
      )}

      {restRemaining !== null && (
        <section
          aria-label="Rest timer"
          className={cn('rounded-panel border p-4', restRunning ? 'border-action-fill bg-action-fill/10' : 'border-line bg-surface')}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Timer className="h-6 w-6 text-action" aria-hidden="true" />
              <div>
                <p className="tabular font-display text-metric text-fg" aria-live="off">
                  {formatSeconds(restRemaining)}
                </p>
                <p className="text-sm text-muted">
                  {restRemaining === 0 ? 'Rest is over. Start your next set.' : `Rest. Target ${restTargetSeconds} s.`}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setRestRunning(!restRunning)}>
                {restRunning ? 'Pause' : 'Resume'}
              </Button>
              <Button
                variant="quiet"
                onClick={() => {
                  setRestRunning(false)
                  setRestRemaining(null)
                }}
              >
                Skip rest
              </Button>
            </div>
          </div>
          {restRemaining === 0 && <span className="sr-only" role="status">Rest is over.</span>}
        </section>
      )}

      <section aria-labelledby="warmup-heading" className="rounded-panel bg-surface p-4">
        <h2 id="warmup-heading" className="font-display text-base font-bold text-fg">
          Warm-up
        </h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field
            label="Your working weight"
            hint="Optional. Used to suggest lighter warm-up sets."
            className="flex-1"
          >
            <TextInput
              type="number"
              min={0}
              step={0.5}
              unit="kg"
              value={workingWeight}
              onChange={(e) => {
                const v = e.target.value
                setWorkingWeights((prev) => {
                  const next = prev.slice()
                  next[currentExerciseIndex] = v
                  return next
                })
              }}
            />
          </Field>
          <Button variant="secondary" onClick={addWarmupSets} disabled={!warmupSuggestions.length}>
            Add warm-up sets
          </Button>
        </div>
        {warmupSuggestions.length > 0 && (
          <p className="tabular mt-2 text-sm text-muted">
            Suggested: {warmupSuggestions.map((s) => `${s.reps} reps at ${s.weight} kg`).join(', then ')}.
          </p>
        )}
      </section>

      {warmupSets.length > 0 && <ol className="space-y-3">{warmupSets.map(renderSet)}</ol>}

      <section aria-labelledby="sets-heading">
        <h2 id="sets-heading" className="sr-only">
          Working sets
        </h2>
        <ol className="space-y-3">{workingSetsOnly.map(renderSet)}</ol>
      </section>

      {isPremium && (
        <section className="space-y-3">
          <Button variant="quiet" loading={suggestLoading} onClick={fetchNextSuggestions}>
            What should I do next?
          </Button>
          {suggestions && (
            <div className="rounded-panel bg-surface p-4">
              {suggestions.nextSuggestions?.length > 0 && (
                <>
                  <h3 className="font-display text-base font-bold text-fg">Try next</h3>
                  <ul className="mt-2 space-y-2">
                    {suggestions.nextSuggestions.map((s: any, idx: number) => (
                      <li key={idx}>
                        <p className="font-semibold text-fg">{s.exerciseName}</p>
                        <p className="text-sm text-muted">{s.reason}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {suggestions.alternativeExercises?.length > 0 && (
                <>
                  <h3 className="mt-4 font-display text-base font-bold text-fg">Swaps for your equipment</h3>
                  <ul className="mt-2 space-y-2">
                    {suggestions.alternativeExercises.map((a: any, idx: number) => (
                      <li key={idx}>
                        <p className="font-semibold text-fg">
                          {a.exerciseName} <span className="font-normal text-muted">instead of {a.swapFor}</span>
                        </p>
                        <p className="text-sm text-muted">{a.reason}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="mt-3 text-sm text-muted">Suggested by AI. Skip anything that hurts.</p>
            </div>
          )}
        </section>
      )}

      <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-line bg-canvas/95 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <Button size="lg" fullWidth loading={finishingWorkout} onClick={finishExercise}>
          {isLastExercise ? 'Finish workout' : 'Next exercise'}
        </Button>
        {!allWorkingSetsDone && (
          <p className="text-center text-sm text-muted">Unsaved sets are skipped.</p>
        )}
        <Button variant="quiet" fullWidth loading={discarding} onClick={discardWorkout}>
          Discard workout
        </Button>
      </div>

      <Dialog
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        title={`Swap ${currentExercise.exerciseName}`}
        description="Pick an alternative that suits you today. Its sets start empty."
      >
        {swapLoading ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : swapError ? (
          <ErrorState onRetry={openSwap}>{swapError}</ErrorState>
        ) : swapOptions.length === 0 ? (
          <Notice tone="info">No alternatives are listed for this exercise yet.</Notice>
        ) : (
          <ul className="space-y-2">
            {swapOptions.map((alt) => (
              <li key={alt.alternativeId}>
                <button
                  type="button"
                  onClick={() => applySwap({ alternativeId: alt.alternativeId, name: alt.name })}
                  className="w-full rounded-control border border-line p-3 text-left hover:bg-raised"
                >
                  <p className="font-semibold text-fg">{alt.name}</p>
                  <p className="mt-1 text-sm capitalize text-muted">
                    {[alt.type?.replace(/_/g, ' '), alt.difficulty, alt.equipment?.join(', ')].filter(Boolean).join('. ')}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  )
}
