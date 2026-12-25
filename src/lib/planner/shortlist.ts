import { createHash } from 'node:crypto'

/**
 * Picks the exercises the AI planner may use (AI-10). The old list was the catalogue sorted by
 * name and cut at 90, so most exercises (everything late in the alphabet) were never offered.
 * This ranks by fit instead, and takes movement patterns in turn so every pattern the person can
 * do is represented; ties are broken by a per-person stable order, so the same person gets the
 * same list but different people see different variety.
 */

export interface ShortlistExercise {
  id: string
  name: string
  category?: string | null
  difficulty?: string | null
  equipment?: string[] | null
  movementPattern?: string[] | null
}

const LEVELS = ['beginner', 'intermediate', 'advanced']
const COMPOUND = new Set(['squat', 'hinge', 'lunge', 'horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull', 'push', 'pull'])

function fitScore(ex: ShortlistExercise, level: string, equipment: string[]): number {
  let score = 0
  const want = LEVELS.indexOf(level)
  const have = LEVELS.indexOf(String(ex.difficulty ?? ''))
  if (want >= 0 && have >= 0) score += have === want ? 3 : have === want - 1 ? 2 : 0
  // Uses equipment they told us they have (not just bodyweight): more relevant to their setup.
  const kit = (ex.equipment ?? []).map(String)
  if (kit.some((e) => e !== 'none' && equipment.includes(e))) score += 1
  if ((ex.movementPattern ?? []).some((p) => COMPOUND.has(p))) score += 1
  if (ex.category === 'strength') score += 1
  return score
}

const tiebreak = (seed: string, id: string) => createHash('sha256').update(`${seed}:${id}`).digest('hex')

export function rankShortlist<T extends ShortlistExercise>(
  pool: T[],
  options: { experienceLevel: string; equipment: string[]; seed: string; limit: number }
): T[] {
  const { experienceLevel, equipment, seed, limit } = options
  const groups = new Map<string, Array<{ ex: T; score: number; tie: string }>>()
  for (const ex of pool) {
    const key = ex.movementPattern?.[0] || ex.category || 'other'
    const list = groups.get(key) ?? []
    list.push({ ex, score: fitScore(ex, experienceLevel, equipment), tie: tiebreak(seed, ex.id) })
    groups.set(key, list)
  }
  const queues = Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, list]) => list.sort((a, b) => b.score - a.score || a.tie.localeCompare(b.tie)))

  const picked: T[] = []
  const seen = new Set<string>()
  for (let round = 0; picked.length < limit && queues.some((q) => q.length > round); round++) {
    for (const q of queues) {
      const item = q[round]
      if (!item || seen.has(item.ex.id)) continue
      seen.add(item.ex.id)
      picked.push(item.ex)
      if (picked.length >= limit) break
    }
  }
  return picked
}
