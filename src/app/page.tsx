import { sql } from 'drizzle-orm'
import { BookOpen, CalendarCheck, Dumbbell, LineChart } from 'lucide-react'
import { db } from '@/db'
import { exercises, muscleGroups } from '@/db/schema'
import { ButtonLink } from '@/components/ui'

// The counts change only when the library is edited, so an hourly refresh is plenty.
export const revalidate = 3600

/** Real library counts, or null when the database cannot be reached (the page then omits them). */
async function libraryCounts() {
  try {
    const [[e], [m]] = await Promise.all([
      db.select({ n: sql<number>`count(*)::int` }).from(exercises),
      db.select({ n: sql<number>`count(*)::int` }).from(muscleGroups),
    ])
    return { exercises: Number(e?.n) || 0, muscles: Number(m?.n) || 0 }
  } catch {
    return null
  }
}

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Learn each movement',
    body: 'Step-by-step instructions, the muscles worked and the common mistakes, for every exercise in the library.',
  },
  {
    icon: CalendarCheck,
    title: 'Plan your week',
    body: 'Build a weekly plan from the library for free, around your goals, equipment and the days you can train.',
  },
  {
    icon: Dumbbell,
    title: 'Log what you lift',
    body: 'Record sets, reps and weight as you train, on your phone in the gym. Workouts count once you finish them.',
  },
  {
    icon: LineChart,
    title: 'See your progress',
    body: 'Your volume, personal records and streak, worked out from the workouts you have logged.',
  },
]

export default async function Home() {
  const counts = await libraryCounts()
  const hasCounts = counts && counts.exercises > 0

  return (
    <div className="bg-canvas">
      <section className="mx-auto max-w-content px-4 pb-14 pt-12 sm:pt-20">
        <h1 className="max-w-reading font-display text-display text-fg">Train with a plan you understand.</h1>
        <p className="mt-5 max-w-reading text-lg text-muted">
          An exercise library with clear instructions, a weekly planner, and a workout log that shows how you are
          progressing.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/auth/signup" size="lg">
            Create a free account
          </ButtonLink>
          <ButtonLink href="/exercises" size="lg" variant="secondary">
            Browse exercises
          </ButtonLink>
        </div>
        <p className="mt-4 text-sm text-muted">Browsing the library needs no account.</p>

        {hasCounts && (
          <dl className="mt-12 grid max-w-reading grid-cols-2 gap-6 border-t border-line pt-8">
            <div>
              <dt className="text-sm text-muted">Exercises</dt>
              <dd className="tabular font-display text-metric text-fg">{counts.exercises}</dd>
            </div>
            {counts.muscles > 0 && (
              <div>
                <dt className="text-sm text-muted">Muscle groups</dt>
                <dd className="tabular font-display text-metric text-fg">{counts.muscles}</dd>
              </div>
            )}
          </dl>
        )}
      </section>

      <section aria-labelledby="what-you-can-do" className="border-t border-line bg-surface">
        <div className="mx-auto max-w-content px-4 py-14">
          <h2 id="what-you-can-do" className="font-display text-title text-fg">
            What you can do here
          </h2>
          <ul className="mt-8 grid gap-8 sm:grid-cols-2">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <Icon className="mt-1 h-6 w-6 shrink-0 text-action" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-heading text-fg">{title}</h3>
                  <p className="mt-1 text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="premium" className="border-t border-line">
        <div className="mx-auto max-w-content px-4 py-14">
          <h2 id="premium" className="font-display text-title text-fg">
            Premium, if you want more help
          </h2>
          <p className="mt-3 max-w-reading text-muted">
            Premium adds AI-made workout plans, an AI coach you can message, and reviews of the workouts you have
            logged. Everything above stays free.
          </p>
          <div className="mt-6">
            <ButtonLink href="/pricing" variant="secondary">
              See Premium
            </ButtonLink>
          </div>
          <p className="mt-8 max-w-reading text-sm text-muted">
            GuideMeCoach gives general fitness guidance, not medical advice. If you have an injury, pain or a
            health condition, check with a doctor or physiotherapist before you start.
          </p>
        </div>
      </section>
    </div>
  )
}
