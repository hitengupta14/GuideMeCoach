import 'server-only'

import { and, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import { exerciseMuscles, exercises, jointInvolvement, muscleGroups } from '@/db/schema'

/**
 * Which joints an exercise loads heavily, for the "avoid this joint" filters (swap options, the
 * planner's catalogue, filtered exercises).
 *
 * The catalogue has no hand-entered joint data, so the load is worked out from what every
 * exercise does have: its movement patterns, its primary muscles and its name. The rules lean
 * cautious: when in doubt a joint counts as loaded, so a filter leaves an exercise out rather than
 * offering it to someone with pain there. This is about which joints a movement works, not advice
 * about anyone's condition. Rows entered by hand in joint_involvement (level "high") are added on
 * top, so curated data always counts.
 *
 * Mobility and rehab drills are gentle by design and are only flagged for impact (jumps, sprints).
 */

export const JOINTS = ['knee', 'lower_back', 'shoulder', 'elbow', 'wrist', 'hip', 'ankle', 'neck'] as const
export type Joint = (typeof JOINTS)[number]

export function isJoint(value: unknown): value is Joint {
  return typeof value === 'string' && (JOINTS as readonly string[]).includes(value)
}

type ExerciseFacts = {
  name: string
  category: string
  movementPattern: string[] | null
  primaryMuscles: string[]
}

const PATTERN_LOAD: Record<string, Joint[]> = {
  squat: ['knee', 'hip'],
  hinge: ['lower_back', 'hip'],
  push: ['shoulder', 'elbow'],
  pull: ['shoulder', 'elbow'],
  rotate: ['lower_back'],
  carry: ['wrist'],
}

// Muscle group names as stored in muscle_groups.name.
function muscleLoad(muscle: string): Joint[] {
  if (muscle === 'quads' || muscle === 'hamstrings') return ['knee']
  if (muscle === 'glutes') return ['hip']
  if (muscle === 'calves' || muscle === 'soleus' || muscle.startsWith('gastrocnemius')) return ['ankle']
  if (muscle === 'biceps' || muscle === 'triceps') return ['elbow']
  if (muscle === 'forearms') return ['wrist']
  if (muscle.endsWith('_delts') || muscle.endsWith('chest') || muscle === 'chest' || muscle === 'lats' || muscle === 'upper_back') return ['shoulder']
  if (muscle === 'lower_back' || muscle === 'obliques') return ['lower_back']
  return []
}

const NAME_LOAD: Array<[RegExp, Joint[]]> = [
  [/\b(jump|jumping|hop|hops|bound|burpee|plyo|plyometric|sprint|running|run|skipping|box jump)\b/, ['knee', 'ankle']],
  [/\b(lunge|lunges|step[- ]?up|split squat|pistol)\b/, ['knee']],
  [/\b(deadlift|good morning|bent[- ]over|hyperextension|back extension|superman)\b/, ['lower_back']],
  [/\b(overhead|shoulder press|military|push press|arnold|handstand|pike)\b/, ['shoulder']],
  [/\b(push[- ]?up|plank|dip|dips|handstand)\b/, ['wrist']],
  [/\bneck\b/, ['neck']],
]

export function heavyJointLoad(ex: ExerciseFacts): Joint[] {
  const out = new Set<Joint>()
  const name = ex.name.toLowerCase()
  const gentle = ex.category === 'mobility' || ex.category === 'rehab'
  for (const [pattern, joints] of NAME_LOAD) {
    if (!pattern.test(name)) continue
    // Impact counts for every kind of exercise; the rest only for strength and cardio work.
    if (gentle && joints[1] !== 'ankle') continue
    joints.forEach((j) => out.add(j))
  }
  if (!gentle) {
    for (const p of ex.movementPattern ?? []) (PATTERN_LOAD[p] ?? []).forEach((j) => out.add(j))
    for (const m of ex.primaryMuscles) muscleLoad(m).forEach((j) => out.add(j))
  }
  return [...out]
}

type Catalogue = Map<string, Joint[]>

// One query over the catalogue (about 500 exercises); not cached, so new exercises count at once.
async function catalogueLoads(): Promise<Catalogue> {
  const rows = await db
    .select({
      id: exercises.id,
      name: exercises.name,
      category: exercises.category,
      movementPattern: exercises.movementPattern,
      primaryMuscles: sql<string[]>`coalesce(array_agg(${muscleGroups.name}) filter (where ${muscleGroups.name} is not null), '{}')`,
    })
    .from(exercises)
    .leftJoin(exerciseMuscles, and(eq(exerciseMuscles.exerciseId, exercises.id), eq(exerciseMuscles.role, 'primary')))
    .leftJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .groupBy(exercises.id)
  const loads: Catalogue = new Map()
  for (const r of rows) {
    loads.set(r.id, heavyJointLoad({ ...r, movementPattern: (r.movementPattern as string[] | null) ?? [], primaryMuscles: r.primaryMuscles ?? [] }))
  }
  return loads
}

/** Ids of exercises that load any of these joints heavily (worked out, plus hand-entered rows). */
export async function exercisesLoadingJoints(joints: readonly string[]): Promise<Set<string>> {
  const wanted = [...new Set(joints.map((j) => j.trim().toLowerCase()).filter(isJoint))]
  if (wanted.length === 0) return new Set()
  const [loads, curated] = await Promise.all([
    catalogueLoads(),
    db
      .select({ exerciseId: jointInvolvement.exerciseId })
      .from(jointInvolvement)
      .where(and(inArray(jointInvolvement.joint, wanted), eq(jointInvolvement.involvementLevel, 'high'))),
  ])
  const ids = new Set(curated.map((r) => r.exerciseId))
  for (const [id, js] of loads) if (js.some((j) => wanted.includes(j))) ids.add(id)
  return ids
}
