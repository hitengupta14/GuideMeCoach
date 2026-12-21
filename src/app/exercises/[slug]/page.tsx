import type { Metadata } from 'next'
import { db } from '@/db'
import { exercises } from '@/db/schema'
import { and, eq, inArray } from 'drizzle-orm'
import { exerciseAlternatives } from '@/db/add-videos-alternatives'
import ExerciseDetailClientPage from './client'

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  try {
    const exercise = await db.query.exercises.findFirst({
      where: and(
        eq(exercises.slug, params.slug),
        eq(exercises.reviewStatus, 'approved')
      ),
      columns: {
        name: true,
        description: true,
      },
    })

    if (!exercise) {
      return {
        title: 'Exercise | GuideMeCoach',
      }
    }

    return {
      title: `${exercise.name} | GuideMeCoach`,
      description: exercise.description,
    }
  } catch {
    return {
      title: 'Exercise | GuideMeCoach',
    }
  }
}

type Alternatives = (typeof exerciseAlternatives)[string]

// The alternatives list is hand-written and names some exercises that are not in the catalog.
// Link only to exercises that exist and are approved, so no link leads to a missing page.
async function availableAlternatives(slug: string): Promise<Alternatives | undefined> {
  const listed = exerciseAlternatives[slug]
  if (!listed) return undefined
  const slugs = Array.from(new Set(Object.values(listed).flat().filter((s): s is string => typeof s === 'string')))
  if (slugs.length === 0) return undefined
  try {
    const rows = await db
      .select({ slug: exercises.slug })
      .from(exercises)
      .where(and(inArray(exercises.slug, slugs), eq(exercises.reviewStatus, 'approved')))
    const found = new Set(rows.map((r) => r.slug))
    return Object.fromEntries(
      Object.entries(listed).map(([kind, items]) => [kind, (items ?? []).filter((s) => found.has(s))])
    ) as Alternatives
  } catch {
    return undefined
  }
}

export default async function ExerciseDetailPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  return <ExerciseDetailClientPage alternatives={await availableAlternatives(params.slug)} />
}

