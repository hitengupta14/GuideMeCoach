import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { apiClient } from '../services/api';

export type QueuedWorkout = {
  /** Becomes the server session id, so a retried upload reuses the same session. */
  id: string;
  userId: string;
  planId?: string;
  dayName: string;
  startTime: number;
  duration: number;
  exercises: Array<{
    exerciseId: string;
    notes: string;
    sets: Array<{ reps: string; weight: string; completed: boolean }>;
  }>;
};

const STORAGE_KEY = 'gm-offline-workouts-v1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * A random (version 4) UUID for a new workout session. It only has to be unique:
 * the server still checks that the session belongs to the signed-in user.
 */
export function newSessionId(): string {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function readQueue(): Promise<QueuedWorkout[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeQueue(queue: QueuedWorkout[]) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

/**
 * Phase 3: Prevent duplicate workout uploads
 * Checks if workout with same ID already exists in queue
 */
export async function enqueueWorkout(workout: QueuedWorkout) {
  const queue = await readQueue();
  
  // Check for duplicate by ID
  const isDuplicate = queue.some(item => item.id === workout.id);
  if (isDuplicate) {
    console.warn(`[WorkoutQueue] Duplicate workout prevented: ${workout.id}`);
    return; // Don't add duplicate
  }
  
  await writeQueue([...queue, workout]);
}

export async function getQueue() {
  return readQueue();
}

export async function clearQueue() {
  await writeQueue([]);
}

let flushing: Promise<{ synced: number; remaining: number }> | null = null;

/**
 * Uploads queued workouts. Only one upload runs at a time; a second call waits for it.
 * Every step is safe to repeat: the session is created once for its id, and the server
 * updates (rather than adds) an exercise log or a set it already has. So a workout that
 * failed half way is simply sent again whole, without creating duplicates.
 */
export function flushQueuedWorkouts(): Promise<{ synced: number; remaining: number }> {
  if (!flushing) flushing = flushOnce().finally(() => { flushing = null; });
  return flushing;
}

async function flushOnce(): Promise<{ synced: number; remaining: number }> {
  const state = await NetInfo.fetch();
  const online = Boolean(state.isConnected && state.isInternetReachable !== false);
  if (!online) return { synced: 0, remaining: (await readQueue()).length };

  let queue = await readQueue();
  // Workouts queued by older versions have a timestamp id; give each a UUID and save it
  // before uploading, so a retry after a failure keeps using the same session.
  if (queue.some((item) => !UUID.test(item.id))) {
    queue = queue.map((item) => (UUID.test(item.id) ? item : { ...item, id: newSessionId() }));
    await writeQueue(queue);
  }
  let synced = 0;
  const remaining: QueuedWorkout[] = [];

  for (const item of queue) {
    try {
      const session: any = await apiClient.startWorkoutSession(item.userId, item.dayName, item.planId, item.id);
      const sessionId = session?.id || session?.data?.id;
      if (!sessionId) throw new Error('No session id');

      for (const ex of item.exercises) {
        const completedSets = ex.sets.filter((s) => s.completed);
        const completedReps = completedSets.reduce((sum, s) => sum + (parseInt(s.reps || '0', 10) || 0), 0);
        const lastWeight = completedSets.length > 0
          ? parseFloat(completedSets[completedSets.length - 1].weight || '0') || 0
          : 0;

        await apiClient.logExercise({
          userId: item.userId,
          sessionId,
          exerciseId: ex.exerciseId,
          plannedSets: ex.sets.length,
          completedSets: completedSets.length,
          completedReps,
          weight: lastWeight,
          duration: item.duration,
          notes: ex.notes,
        });

        for (let i = 0; i < ex.sets.length; i += 1) {
          const s = ex.sets[i];
          const reps = parseInt(String(s.reps || '').trim() || '0', 10);
          const weight = parseFloat(String(s.weight || '').trim() || '0');
          const hasData =
            Boolean(s.completed) ||
            (Number.isFinite(reps) && reps > 0) ||
            (Number.isFinite(weight) && weight > 0);

          if (!hasData) continue;

          await apiClient.saveWorkoutSet({
            sessionId,
            exerciseId: ex.exerciseId,
            setNumber: i + 1,
            completedReps: Number.isFinite(reps) && reps > 0 ? reps : undefined,
            weight: Number.isFinite(weight) && weight > 0 ? weight : undefined,
          });
        }
      }

      const completedAt = Number.isFinite(item.startTime)
        ? new Date(item.startTime + (Number(item.duration || 0) || 0) * 60_000)
        : new Date();
      await apiClient.updateWorkoutSession(sessionId, { duration: item.duration, completedAt });

      synced += 1;
    } catch (err) {
      remaining.push(item);
    }
  }

  // Keep anything queued while this upload was running.
  const seen = new Set(queue.map((item) => item.id));
  const added = (await readQueue()).filter((item) => !seen.has(item.id));
  await writeQueue([...remaining, ...added]);
  return { synced, remaining: remaining.length + added.length };
}

export async function onReconnectFlush(callback?: (synced: number, remaining: number) => void) {
  return NetInfo.addEventListener(async (state) => {
    const online = Boolean(state.isConnected && state.isInternetReachable !== false);
    if (online) {
      const { synced, remaining } = await flushQueuedWorkouts();
      if (callback) callback(synced, remaining);
    }
  });
}
