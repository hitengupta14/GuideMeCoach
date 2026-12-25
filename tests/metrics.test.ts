// Training metrics (WRK-05, WRK-06) and achievements (WRK-04), checked against hand-worked examples.
import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { exercises, notificationPreferences, pushTokens, userAchievements, users, workoutSessions, workoutSets } from '@/db/schema'
import {
  currentDayStreak,
  dayKey,
  localHour,
  logVolume,
  longestDayStreak,
  longestWeekStreak,
  maxWorkoutsInWindow,
  nextLocalHour,
  setVolume,
  trainingDays,
  weekStreak,
  weeklyCounts,
  zonedTime,
} from '@/lib/metrics/training'
import { ACHIEVEMENT_RULES, evaluate, type AchievementStats } from '@/lib/achievements/rules'

after(() => client.end())

const IST = 'Asia/Kolkata'
const NY = 'America/New_York'

test('a workout at 00:30 in India counts on that Indian day, not the previous UTC day', () => {
  const at = new Date('2026-12-24T19:00:00Z') // 00:30 on 25 December in India
  assert.equal(dayKey(at, IST), '2026-12-25')
  assert.equal(dayKey(at, 'UTC'), '2026-12-24')
  assert.equal(localHour(at, IST), 0)
})

test('day streaks: yesterday keeps a streak going, a missed day ends it', () => {
  const days = new Set(['2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24'])
  assert.equal(currentDayStreak(days, '2026-12-25'), 2) // 23rd and 24th; today not over yet
  assert.equal(currentDayStreak(days, '2026-12-24'), 2)
  assert.equal(currentDayStreak(days, '2026-12-26'), 0) // the 25th was missed
  assert.equal(longestDayStreak(days), 2)
  assert.equal(longestDayStreak(new Set()), 0)
})

test('two workouts on one Indian day are one training day', () => {
  const days = trainingDays([new Date('2026-12-24T19:00:00Z'), new Date('2026-12-25T10:00:00Z')], IST)
  assert.deepEqual([...days], ['2026-12-25'])
})

test('weeks start on Monday in the person\'s zone, and the current week is included', () => {
  // Monday 21 Dec 00:15 IST is Sunday 20 Dec 18:45 UTC.
  const counts = weeklyCounts([new Date('2026-12-20T18:45:00Z'), new Date('2026-12-14T06:00:00Z')], '2026-12-25', 3, IST)
  assert.deepEqual(counts, [
    { weekStart: '2026-12-07', workouts: 0 },
    { weekStart: '2026-12-14', workouts: 1 },
    { weekStart: '2026-12-21', workouts: 1 },
  ])
})

test('week streaks: an unfinished week does not break the run', () => {
  const at = (s: string) => new Date(`${s}T06:00:00Z`)
  const done = ['2026-11-30', '2026-12-02', '2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16'].map(at)
  assert.equal(weekStreak(done, '2026-12-22', 2, IST), 3) // this week has none yet
  assert.equal(weekStreak([...done, at('2026-12-21'), at('2026-12-22')], '2026-12-23', 2, IST), 4)
  assert.equal(longestWeekStreak(done, 2, IST), 3)
  assert.equal(maxWorkoutsInWindow(done, 7, IST), 2)
  assert.equal(maxWorkoutsInWindow(done, 30, IST), 6)
})

test('volume is weight × reps, never weight × number of entries × sets', () => {
  assert.equal(setVolume({ weight: 60, reps: 8 }), 480)
  assert.equal(setVolume({ weight: null, reps: 8 }), 0)
  assert.equal(setVolume({ weight: 60, reps: -1 }), 0)
  // "10,9,8" at 50 kg is 27 reps: 1,350 kg. The old formula gave 50 × 3 × sets.
  assert.equal(logVolume({ weight: 50, reps: '10,9,8' }), 1350)
  assert.equal(logVolume({ weight: 50, reps: '' }), 0)
})

test('local hours: 18:00 in India is 12:30 UTC; New York keeps 18:00 across daylight saving', () => {
  assert.equal(zonedTime('2026-12-25', 18, IST).toISOString(), '2026-12-25T12:30:00.000Z')
  assert.equal(zonedTime('2026-01-15', 18, NY).toISOString(), '2026-01-15T23:00:00.000Z')
  assert.equal(zonedTime('2026-07-15', 18, NY).toISOString(), '2026-07-15T22:00:00.000Z')
  assert.equal(nextLocalHour(new Date('2026-12-25T12:00:00Z'), 18, IST).toISOString(), '2026-12-25T12:30:00.000Z')
  assert.equal(nextLocalHour(new Date('2026-12-25T13:00:00Z'), 18, IST).toISOString(), '2026-12-26T12:30:00.000Z')
})

// ---- Achievements: each rule at, below and above its threshold ------------------------------

const day = (n: number) => new Date(Date.UTC(2026, 0, 5) + n * 86_400_000 + 6 * 3600_000) // Mondays at n % 7 === 0
const stats = (over: Partial<AchievementStats> = {}): AchievementStats => ({ completedAt: [], sets: [], checkins: 0, tz: IST, today: '2026-12-25', ...over })
const met = (s: AchievementStats, slug: string) => evaluate(s).find((r) => r.rule.slug === slug)!
const workouts = (n: number, gap = 3) => Array.from({ length: n }, (_, i) => day(i * gap))

test('workout-count rules at, below and above their thresholds', () => {
  for (const [slug, target] of [['first_workout', 1], ['workouts_10', 10], ['workouts_50', 50]] as const) {
    assert.equal(met(stats({ completedAt: workouts(target - 1) }), slug).met, false, `${slug} below`)
    assert.equal(met(stats({ completedAt: workouts(target) }), slug).met, true, `${slug} at`)
    assert.equal(met(stats({ completedAt: workouts(target + 1) }), slug).met, true, `${slug} above`)
  }
  assert.equal(met(stats({ completedAt: workouts(5) }), 'workouts_10').progress, 50)
})

test('busy month: 12 workouts inside 30 days, not 12 spread out', () => {
  assert.equal(met(stats({ completedAt: workouts(12, 2) }), 'month_12').met, true) // 12 in 23 days
  assert.equal(met(stats({ completedAt: workouts(11, 2) }), 'month_12').met, false)
  assert.equal(met(stats({ completedAt: workouts(12, 3) }), 'month_12').met, false) // 12 over 34 days: 11 fit in 30
})

test('steady weeks: twice a week for 4 (and 12) weeks in a row; a gap week restarts it', () => {
  const twiceWeekly = (weeks: number, skip = -1) => Array.from({ length: weeks }, (_, w) => (w === skip ? [] : [day(w * 7), day(w * 7 + 2)])).flat()
  assert.equal(met(stats({ completedAt: twiceWeekly(4) }), 'steady_4_weeks').met, true)
  assert.equal(met(stats({ completedAt: twiceWeekly(3) }), 'steady_4_weeks').met, false)
  assert.equal(met(stats({ completedAt: twiceWeekly(5, 2) }), 'steady_4_weeks').met, false)
  assert.equal(met(stats({ completedAt: twiceWeekly(12) }), 'steady_12_weeks').met, true)
  assert.equal(met(stats({ completedAt: twiceWeekly(11) }), 'steady_12_weeks').met, false)
})

const set = (sessionId: string, exerciseId: string, weight: number, reps: number, n: number) => ({ sessionId, exerciseId, weight, reps, performedAt: day(n) })

test('personal best needs a heavier set than an earlier one on the same exercise', () => {
  assert.equal(met(stats({ sets: [set('s1', 'squat', 60, 5, 0)] }), 'first_pr').met, false) // nothing to beat
  assert.equal(met(stats({ sets: [set('s1', 'squat', 60, 5, 0), set('s2', 'squat', 60, 5, 2)] }), 'first_pr').met, false)
  assert.equal(met(stats({ sets: [set('s1', 'squat', 60, 5, 0), set('s2', 'bench', 70, 5, 2)] }), 'first_pr').met, false)
  assert.equal(met(stats({ sets: [set('s1', 'squat', 60, 5, 0), set('s2', 'squat', 62.5, 3, 2)] }), 'first_pr').met, true)
})

test('tonne session: 1,000 kg of weight × reps in one workout', () => {
  const below = [set('s1', 'a', 100, 5, 0), set('s1', 'a', 100, 4, 0)] // 900
  assert.equal(met(stats({ sets: below }), 'volume_1000').met, false)
  assert.equal(met(stats({ sets: [...below, set('s1', 'a', 100, 1, 0)] }), 'volume_1000').met, true) // exactly 1,000
  assert.equal(met(stats({ sets: [...below, set('s2', 'a', 100, 5, 1)] }), 'volume_1000').met, false) // split over two workouts
})

test('welcome back: a workout after 14 or more days off', () => {
  assert.equal(met(stats({ completedAt: [day(0), day(13)] }), 'comeback').met, false)
  assert.equal(met(stats({ completedAt: [day(0), day(14)] }), 'comeback').met, true)
})

test('check-ins: 4 weekly check-ins', () => {
  assert.equal(met(stats({ checkins: 3 }), 'checkins_4').met, false)
  assert.equal(met(stats({ checkins: 4 }), 'checkins_4').met, true)
  assert.equal(new Set(ACHIEVEMENT_RULES.map((r) => r.slug)).size, ACHIEVEMENT_RULES.length)
})

test('finishing a first workout earns "Getting started" once; opening the list backfills', async () => {
  const { POST: startSession } = await import('@/app/api/workouts/sessions/route')
  const { PUT: finishSession } = await import('@/app/api/workouts/sessions/[id]/route')
  const { GET: list } = await import('@/app/api/engagement/achievements/route')
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
  const { id: userId } = await createUser()

  const session = await (await startSession(await request('/api/workouts/sessions', { userId, body: { dayName: 'Day 1' } }))).json()
  const finished = await (await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { duration: 30 } }), ctx(session.id))).json()
  assert.deepEqual(finished.newAchievements.map((a: any) => a.slug), ['first_workout'])

  const again = await (await list(await request('/api/engagement/achievements', { userId }))).json()
  assert.equal(again.newlyEarned.length, 0)
  assert.equal(again.achievements.find((a: any) => a.slug === 'first_workout').isEarned, true)
  assert.equal(again.achievements.find((a: any) => a.slug === 'workouts_10').progress, 10)
  assert.equal((await db.select().from(userAchievements).where(eq(userAchievements.userId, userId))).length, 1)

  // Someone with a history from before this code gets their badges when they open the list.
  const { id: veteran } = await createUser()
  const [ex] = await db.insert(exercises).values({ name: `Squat ${randomUUID()}`, slug: randomUUID(), category: 'strength', difficulty: 'beginner', equipment: ['barbell'], location: 'gym', description: 'Test', stepByStep: [] }).returning()
  for (let i = 0; i < 10; i++) {
    const at = new Date(Date.now() - (20 - i) * 86_400_000) // 10 days in a row: spans at most 3 weeks
    const [s] = await db.insert(workoutSessions).values({ userId: veteran, dayName: 'A', duration: 40, status: 'completed', startedAt: at, completedAt: at }).returning()
    await db.insert(workoutSets).values({ userId: veteran, sessionId: s.id, exerciseId: ex.id, setNumber: 1, completedReps: 5, weight: 60 + i * 2.5, performedAt: at })
  }
  const vet = await (await list(await request('/api/engagement/achievements', { userId: veteran }))).json()
  assert.deepEqual(vet.newlyEarned.map((a: any) => a.slug).sort(), ['first_pr', 'first_workout', 'workouts_10'])
})

test('reminders go out once a day, after the person\'s own hour', async () => {
  process.env.CRON_SECRET = 'test-cron-secret'
  const { GET: cron } = await import('@/app/api/cron/daily-reminders/route')
  const run = async () => (await cron(new Request('http://localhost/api/cron/daily-reminders', { headers: { authorization: 'Bearer test-cron-secret' } }) as any)).json()

  const { id: due } = await createUser()
  const { id: notYet } = await createUser()
  const hourNow = localHour(new Date(), IST)
  await db.update(users).set({ timezone: IST }).where(eq(users.id, due))
  await db.insert(notificationPreferences).values({ userId: due, reminderHour: 0 })
  // Later today in India, if there is a later hour; otherwise this person is due too and is skipped below.
  await db.insert(notificationPreferences).values({ userId: notYet, reminderHour: Math.min(23, hourNow + 1) })
  for (const userId of [due, notYet]) {
    await db.insert(pushTokens).values({ userId, token: `ExponentPushToken[${randomUUID()}]`, platform: 'android' })
  }

  await run()
  const prefsOf = async (id: string) => (await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, id)))[0]
  assert.equal((await prefsOf(due)).lastReminderOn, dayKey(new Date(), IST))
  if (hourNow < 23) assert.equal((await prefsOf(notYet)).lastReminderOn, null)

  // A second run the same day sends nothing more to the first person (the upsert would touch updatedAt).
  const before = (await prefsOf(due)).updatedAt
  await run()
  const afterRun = await prefsOf(due)
  assert.equal(afterRun.lastReminderOn, dayKey(new Date(), IST))
  assert.equal(afterRun.updatedAt?.getTime(), before?.getTime())
})

test('the device time zone is stored only when it is a real zone', async () => {
  const { POST: setZone } = await import('@/app/api/user/timezone/route')
  const { id: userId } = await createUser()
  const send = async (timezone: unknown) => setZone(await request('/api/user/timezone', { userId, body: { timezone } }))

  assert.equal((await send('Mars/Olympus')).status, 400)
  assert.equal((await send(42)).status, 400)
  assert.equal((await setZone(await request('/api/user/timezone', { body: { timezone: NY } }))).status, 401)
  assert.deepEqual(await (await send(NY)).json(), { timezone: NY, changed: true })
  assert.deepEqual(await (await send(NY)).json(), { timezone: NY, changed: false })
  assert.equal((await db.select().from(users).where(eq(users.id, userId)))[0].timezone, NY)
})

test('the calendar shows a workout on the last evening of the month, on the person\'s own day', async () => {
  const { GET: calendar } = await import('@/app/api/engagement/calendar/route')
  const { id: userId } = await createUser({ timezone: IST })
  // 31 Jan 2026 at 20:00 in India, and 1 Feb 00:30 in India (still 31 Jan in UTC).
  for (const at of [new Date('2026-01-31T14:30:00Z'), new Date('2026-01-31T19:00:00Z')]) {
    await db.insert(workoutSessions).values({ userId, dayName: 'A', duration: 30, status: 'completed', startedAt: at, completedAt: at })
  }
  const jan = await (await calendar(await request('/api/engagement/calendar?year=2026&month=0', { userId }))).json()
  assert.deepEqual(Object.keys(jan.sessionsByDate), ['2026-01-31'])
  assert.equal(jan.totalWorkouts, 1)
  const feb = await (await calendar(await request('/api/engagement/calendar?year=2026&month=1', { userId }))).json()
  assert.deepEqual(Object.keys(feb.sessionsByDate), ['2026-02-01'])
})
