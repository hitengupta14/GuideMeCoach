import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { exerciseAlternatives, exercises, painEntries, users, userMedicalHistory } from '@/db/schema'
import { desc, eq, inArray, sql } from 'drizzle-orm'
import { exercisesLoadingJoints } from '@/lib/exercise-joints'
import { verifySession } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

function normalizeEquipment(values: unknown): string[] {
  const raw = Array.isArray(values) ? values : []
  const out = new Set<string>()

  const mapOne = (v: unknown) => {
    if (typeof v !== 'string') return
    const s = v.trim().toLowerCase()
    if (!s) return

    const mapping: Record<string, string> = {
      dumbbells: 'dumbbell',
      dumbbell: 'dumbbell',
      barbell: 'barbell',
      kettlebells: 'kettlebell',
      kettlebell: 'kettlebell',
      resistance_bands: 'resistance_band',
      resistance_band: 'resistance_band',
      bands: 'resistance_band',
      band: 'resistance_band',
      machine: 'machine',
      machines: 'machine',
      cable: 'cable',
      cable_machine: 'cable',
      pullupbar: 'pull_up_bar',
      pull_up_bar: 'pull_up_bar',
      pullup_bar: 'pull_up_bar',
      bench: 'bench',
      none: 'none',
    }

    out.add(mapping[s] || s)
  }

  raw.forEach(mapOne)
  return Array.from(out)
}

const LEVEL: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 }

async function similarExercises(exerciseId: string) {
  const ranked = await db.execute<{ id: string }>(sql`
    with base as (
      select id, movement_pattern, difficulty from exercises where id = ${exerciseId}
    ), base_muscles as (
      select muscle_group_id from exercise_muscles where exercise_id = ${exerciseId} and role = 'primary'
    )
    select e.id
    from exercises e
    join base on e.id <> base.id and e.movement_pattern && base.movement_pattern
    join exercise_muscles m on m.exercise_id = e.id and m.role = 'primary'
      and m.muscle_group_id in (select muscle_group_id from base_muscles)
    where e.review_status = 'approved'
    group by e.id, e.difficulty, base.difficulty, e.name
    order by count(*) desc,
      abs(array_position(array['beginner','intermediate','advanced'], e.difficulty::text)
        - array_position(array['beginner','intermediate','advanced'], base.difficulty::text)),
      e.name
    limit 24
  `)
  const ids = Array.from(ranked as unknown as Array<{ id: string }>, (r) => r.id)
  if (ids.length === 0) return []
  const [base] = await db.select({ difficulty: exercises.difficulty, equipment: exercises.equipment }).from(exercises).where(eq(exercises.id, exerciseId)).limit(1)
  const rows = await db
    .select({
      alternativeId: exercises.id,
      name: exercises.name,
      slug: exercises.slug,
      category: exercises.category,
      difficulty: exercises.difficulty,
      equipment: exercises.equipment,
      location: exercises.location,
    })
    .from(exercises)
    .where(inArray(exercises.id, ids))
  const order = new Map(ids.map((id, i) => [id, i]))
  return rows
    .sort((a, b) => order.get(a.alternativeId)! - order.get(b.alternativeId)!)
    .map((r) => {
      const free = (r.equipment as string[]).includes('none') && !(base?.equipment as string[] | undefined)?.includes('none')
      const step = (LEVEL[r.difficulty] ?? 1) - (LEVEL[base?.difficulty ?? 'intermediate'] ?? 1)
      const type = free ? 'equipment_free' : step < 0 ? 'easier' : step > 0 ? 'harder' : 'same_level'
      return { type, ...r }
    })
}

export async function GET(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const exerciseId = request.nextUrl.searchParams.get('exerciseId')
    if (!exerciseId) {
      return NextResponse.json({ error: 'exerciseId is required' }, { status: 400 })
    }

    const [user] = await db
      .select({
        preferredLocation: users.preferredLocation,
        availableEquipment: users.availableEquipment,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    const [medical] = await db
      .select({
        affectedJoints: userMedicalHistory.affectedJoints,
        excludeHighImpactActivities: userMedicalHistory.excludeHighImpactActivities,
        excludeHeavyLifting: userMedicalHistory.excludeHeavyLifting,
        excludeOverheadMovements: userMedicalHistory.excludeOverheadMovements,
      })
      .from(userMedicalHistory)
      .where(eq(userMedicalHistory.userId, userId))
      .limit(1)

    const [recentPain] = await db
      .select({ joints: painEntries.joints })
      .from(painEntries)
      .where(eq(painEntries.userId, userId))
      .orderBy(desc(painEntries.recordedAt))
      .limit(1)

    const painJoints = Object.entries((recentPain?.joints || {}) as Record<string, number>)
      .filter(([, level]) => typeof level === 'number' && level >= 5)
      .map(([joint]) => joint)

    const affectedJoints = Array.from(
      new Set([...(medical?.affectedJoints || []), ...painJoints])
    ) as string[]

    const alternatives = await db
      .select({
        type: exerciseAlternatives.type,
        alternativeId: exercises.id,
        name: exercises.name,
        slug: exercises.slug,
        category: exercises.category,
        difficulty: exercises.difficulty,
        equipment: exercises.equipment,
        location: exercises.location,
      })
      .from(exerciseAlternatives)
      .innerJoin(exercises, eq(exerciseAlternatives.alternativeId, exercises.id))
      .where(eq(exerciseAlternatives.exerciseId, exerciseId))

    // With no hand-picked alternatives, offer exercises with the same movement pattern that work
    // the same primary muscles, closest in difficulty first.
    if (alternatives.length === 0) alternatives.push(...(await similarExercises(exerciseId)))

    let filtered = alternatives

    // Location filter (if user has a preference)
    const location = (user?.preferredLocation || 'both') as string
    if (location !== 'both') {
      filtered = filtered.filter((a) => a.location === 'both' || a.location === location)
    }

    // Equipment filter (best-effort normalization)
    const equipment = normalizeEquipment(user?.availableEquipment)
    if (equipment.length > 0) {
      filtered = filtered.filter((a) => {
        const exEq = (a.equipment || []) as unknown as string[]
        if (exEq.includes('none')) return true
        return exEq.some((e) => equipment.includes(String(e)))
      })
    }

    // Joint safety: leave out exercises that load an affected or painful joint heavily.
    if (affectedJoints.length > 0 && filtered.length > 0) {
      const excludeIds = await exercisesLoadingJoints(affectedJoints)
      filtered = filtered.filter((a) => !excludeIds.has(a.alternativeId))
    }

    // Heuristic movement restrictions (same rules as filtered-exercises route, scoped to alternatives only)
    if (medical?.excludeHighImpactActivities) {
      filtered = filtered.filter((a) => {
        const text = `${a.name}`.toLowerCase()
        return !(text.includes('running') || text.includes('jump') || text.includes('plyometric') || text.includes('high-impact'))
      })
    }
    if (medical?.excludeHeavyLifting) {
      filtered = filtered.filter((a) => {
        const text = `${a.name}`.toLowerCase()
        return !(text.includes('deadlift') || text.includes('heavy') || text.includes('max'))
      })
    }
    if (medical?.excludeOverheadMovements) {
      filtered = filtered.filter((a) => {
        const text = `${a.name}`.toLowerCase()
        return !(text.includes('overhead') || text.includes('shoulder press') || text.includes('pull-up'))
      })
    }

    return NextResponse.json({
      options: filtered.slice(0, 8),
      meta: {
        total: alternatives.length,
        returned: filtered.length,
        affectedJoints,
      },
    })
  } catch (error) {
    console.error('Swap options error:', error)
    return NextResponse.json({ error: 'Failed to load swap options' }, { status: 500 })
  }
}
