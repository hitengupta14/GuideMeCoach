/**
 * Training metrics (WRK-05, WRK-06): one tested place for days, streaks, weeks and volume, so every
 * screen shows the same numbers. Days and weeks are the person's own, in their time zone; a
 * workout at 00:30 in India counts on that Indian day, not on the previous UTC day.
 */

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata'

/** A valid IANA time zone, or the default. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_TIME_ZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return tz
  } catch {
    return DEFAULT_TIME_ZONE
  }
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 64 || !tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function parts(date: Date, tz: string) {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    formatters.set(tz, f)
  }
  const out: Record<string, string> = {}
  for (const p of f.formatToParts(date)) out[p.type] = p.value
  return out
}

/** The calendar day (YYYY-MM-DD) of an instant, in the person's time zone. */
export function dayKey(date: Date, tz: string = DEFAULT_TIME_ZONE): string {
  const p = parts(date, tz)
  return `${p.year}-${p.month}-${p.day}`
}

/** The hour (0-23) of an instant, in the person's time zone. */
export function localHour(date: Date, tz: string = DEFAULT_TIME_ZONE): number {
  return Number(parts(date, tz).hour) % 24
}

/** Day keys are plain dates, so stepping them is done in UTC, where every day has 24 hours. */
export function addDays(key: string, n: number): string {
  const d = new Date(`${key}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000)
}

/** Monday of the week containing a day key. */
export function weekStartKey(key: string): string {
  const dow = new Date(`${key}T00:00:00Z`).getUTCDay() // 0 = Sunday
  return addDays(key, -((dow + 6) % 7))
}

export function trainingDays(completedAt: Date[], tz: string = DEFAULT_TIME_ZONE): Set<string> {
  return new Set(completedAt.map((d) => dayKey(d, tz)))
}

/**
 * Consecutive training days up to today. A streak is still current if the last workout was
 * yesterday (today is not over yet); it ends after a full day without training.
 */
export function currentDayStreak(days: Set<string>, today: string): number {
  let cursor = days.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (days.has(cursor)) {
    streak++
    cursor = addDays(cursor, -1)
  }
  return streak
}

export function longestDayStreak(days: Set<string>): number {
  let best = 0
  let run = 0
  let prev: string | null = null
  for (const key of Array.from(days).sort()) {
    run = prev && daysBetween(prev, key) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = key
  }
  return best
}

/** Workouts per Monday-start week for the last `weeks` weeks, oldest first. */
export function weeklyCounts(completedAt: Date[], today: string, weeks: number, tz: string = DEFAULT_TIME_ZONE) {
  const thisWeek = weekStartKey(today)
  const counts = new Map<string, number>()
  for (const d of completedAt) {
    const w = weekStartKey(dayKey(d, tz))
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  return Array.from({ length: weeks }, (_, i) => {
    const weekStart = addDays(thisWeek, -7 * (weeks - 1 - i))
    return { weekStart, workouts: counts.get(weekStart) ?? 0 }
  })
}

/**
 * Weeks in a row, ending with the current or the last full week, with at least `minWorkouts`
 * workouts. A week still in progress does not break the run.
 */
export function weekStreak(completedAt: Date[], today: string, minWorkouts: number, tz: string = DEFAULT_TIME_ZONE): number {
  const counts = new Map<string, number>()
  for (const d of completedAt) {
    const w = weekStartKey(dayKey(d, tz))
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  let week = weekStartKey(today)
  let streak = 0
  if ((counts.get(week) ?? 0) >= minWorkouts) streak++
  week = addDays(week, -7)
  while ((counts.get(week) ?? 0) >= minWorkouts) {
    streak++
    week = addDays(week, -7)
  }
  return streak
}

/** Longest run of qualifying weeks anywhere in the history. */
export function longestWeekStreak(completedAt: Date[], minWorkouts: number, tz: string = DEFAULT_TIME_ZONE): number {
  const counts = new Map<string, number>()
  for (const d of completedAt) {
    const w = weekStartKey(dayKey(d, tz))
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  const qualifying = Array.from(counts.entries()).filter(([, n]) => n >= minWorkouts).map(([w]) => w).sort()
  let best = 0
  let run = 0
  let prev: string | null = null
  for (const w of qualifying) {
    run = prev && daysBetween(prev, w) === 7 ? run + 1 : 1
    best = Math.max(best, run)
    prev = w
  }
  return best
}

/** Most workouts in any window of `windowDays` consecutive days. */
export function maxWorkoutsInWindow(completedAt: Date[], windowDays: number, tz: string = DEFAULT_TIME_ZONE): number {
  const days = completedAt.map((d) => dayKey(d, tz)).sort()
  let best = 0
  let start = 0
  for (let end = 0; end < days.length; end++) {
    while (daysBetween(days[start], days[end]) >= windowDays) start++
    best = Math.max(best, end - start + 1)
  }
  return best
}

/** Volume of one set: weight × reps (kg). Missing or negative values count as nothing. */
export function setVolume(set: { weight?: number | null; reps?: number | null }): number {
  const w = Number(set.weight)
  const r = Number(set.reps)
  return Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0 ? w * r : 0
}

/** Volume from a log row that holds reps as a list like "10,9,8": weight × total reps. */
export function logVolume(log: { weight?: number | null; reps?: string | null }): number {
  const reps = String(log.reps ?? '')
    .split(',')
    .map((r) => parseInt(r, 10))
    .filter((r) => Number.isFinite(r) && r > 0)
  const w = Number(log.weight)
  return Number.isFinite(w) && w > 0 ? w * reps.reduce((a, b) => a + b, 0) : 0
}

/** Minutes the zone is ahead of UTC at an instant (India: 330). */
export function zoneOffsetMinutes(at: Date, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
  const p: Record<string, number> = {}
  for (const part of f.formatToParts(at)) if (part.type !== 'literal') p[part.type] = Number(part.value)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second)
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000)
}

/** The instant of `hour`:00 on a local day in a zone. */
export function zonedTime(key: string, hour: number, tz: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d, hour)
  let at = new Date(guess - zoneOffsetMinutes(new Date(guess), tz) * 60_000)
  // Once more, in case the guess fell on the other side of a daylight-saving change.
  at = new Date(guess - zoneOffsetMinutes(at, tz) * 60_000)
  return at
}

/** The next time it is `hour`:00 for the person: today if still ahead, otherwise tomorrow. */
export function nextLocalHour(now: Date, hour: number, tz: string): Date {
  const today = dayKey(now, tz)
  const t = zonedTime(today, hour, tz)
  return t.getTime() > now.getTime() ? t : zonedTime(addDays(today, 1), hour, tz)
}
