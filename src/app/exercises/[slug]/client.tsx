'use client'

import { useEffect, useState } from 'react'
import { Dumbbell } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { Exercise } from '@/db/schema'
import { ExerciseAlternatives } from '@/components/ExerciseAlternatives'
import { RelatedExercises } from '@/components/RelatedExercises'
import type { exerciseAlternatives } from '@/db/add-videos-alternatives'
import { usePlanHistory } from '@/context/PlanContext'

type ExerciseWithMuscles = Exercise & {
  muscles?: Array<{
    muscleGroupId: string
    muscleGroupName: string
    role: string
  }>
}

async function fetchExerciseBySlug(slug: string) {
  const response = await fetch(`/api/exercises/${encodeURIComponent(slug)}`)
  if (!response.ok) {
    throw new Error('Failed to fetch exercise')
  }
  const data = await response.json()
  if (!data?.exercise) throw new Error('Exercise not found')
  return data.exercise as ExerciseWithMuscles
}

async function fetchAllExercises() {
  const limit = 100
  const response = await fetch(`/api/exercises?includeMuscles=true&limit=${limit}&page=1`)
  if (!response.ok) {
    throw new Error('Failed to fetch exercises')
  }

  const first = await response.json()
  const firstItems = (first?.items ?? first?.exercises ?? []) as ExerciseWithMuscles[]
  const total = typeof first?.total === 'number' ? first.total : firstItems.length

  if (firstItems.length >= total) return firstItems

  const totalPages = Math.ceil(total / limit)
  const pages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, idx) => {
      const page = idx + 2
      return fetch(`/api/exercises?includeMuscles=true&limit=${limit}&page=${page}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to fetch exercises'))))
    })
  )

  const rest = pages.flatMap((p) => (p?.items ?? p?.exercises ?? []) as ExerciseWithMuscles[])
  return [...firstItems, ...rest]
}

// YouTube's privacy-enhanced player sets no tracking cookies until the video is played.
// The site's content security policy allows frames from this domain only.
function youtubeEmbedUrl(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
  return match ? `https://www.youtube-nocookie.com/embed/${match[1]}` : null
}

export default function ExerciseDetailClientPage({
  alternatives,
}: {
  alternatives?: (typeof exerciseAlternatives)[string]
}) {
  const [mounted, setMounted] = useState(false)
  const params = useParams()
  const router = useRouter()
  const { previousPage } = usePlanHistory()
  const slug = params.slug as string

  const { data: exercise, isLoading, error } = useQuery({
    queryKey: ['exercise', slug],
    queryFn: () => fetchExerciseBySlug(slug),
    enabled: mounted,
  })

  const { data: allExercises } = useQuery({
    queryKey: ['allExercises'],
    queryFn: () => fetchAllExercises(),
    enabled: mounted,
  })

  useEffect(() => {
    setMounted(true)
  }, [])

  const showLoading = !mounted || isLoading

  if (showLoading) {
    return (
      <div className="min-h-screen bg-raised flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill"></div>
          <p className="mt-4 text-muted">Loading exercise...</p>
        </div>
      </div>
    )
  }

  if (error || !exercise) {
    return (
      <div className="min-h-screen bg-raised">
        <div className="container py-12">
          <div className="bg-danger/10 border border-danger/50 rounded-2xl p-6 text-center max-w-md mx-auto">
            <p className="text-danger font-semibold">Exercise not found</p>
            <p className="text-danger text-sm mt-1">The exercise you're looking for doesn't exist.</p>
            <Link href="/exercises" className="mt-4 inline-block text-action font-semibold hover:underline">
              ← Back to Exercises
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const difficultyColors: Record<string, string> = {
    beginner: 'bg-success/10 text-success',
    intermediate: 'bg-caution/10 text-caution',
    advanced: 'bg-danger/10 text-danger',
  }

  const categoryIcons: Record<string, string> = {
    strength: '',
    mobility: '',
    rehab: '',
    cardio: '',
  }

  // Prevent the extremely rare but real case where user-provided content contains `</script>`
  // which can prematurely terminate the tag.
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ExerciseAction',
    name: exercise.name,
    description: exercise.description,
    exerciseType: exercise.category,
    intensityLevel: exercise.difficulty,
    instructions: exercise.stepByStep,
    video: exercise.videos?.demoVideo
      ? {
          '@type': 'VideoObject',
          name: `How to perform ${exercise.name}`,
          description: exercise.description,
          contentUrl: exercise.videos.demoVideo,
        }
      : undefined,
  }).replace(/</g, '\\u003c')

  return (
    <div className="min-h-screen bg-raised">
      {/* SEO: Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd,
        }}
      />

      {/* Header */}
      <div className="text-fg py-8">
        <div className="container">
          <button
            onClick={() => {
              if (previousPage && previousPage !== '/exercises') {
                router.push(previousPage)
              } else {
                router.back()
              }
            }}
            className="text-muted hover:text-fg mb-4 inline-block"
          >
            ← Back
          </button>
          <div className="flex items-start justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <span className="text-4xl">{categoryIcons[exercise.category]}</span>
                <span className={`px-3 py-1 rounded text-sm font-semibold ${difficultyColors[exercise.difficulty]}`}>
                  {exercise.difficulty.charAt(0).toUpperCase() + exercise.difficulty.slice(1)}
                </span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold">{exercise.name}</h1>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="container py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-8">
            {/* Description */}
            <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
              <h2 className="text-2xl font-bold text-fg mb-4">Overview</h2>
              <p className="text-fg leading-relaxed">{exercise.description}</p>
            </section>

            {/* Step by Step */}
            {exercise.stepByStep && exercise.stepByStep.length > 0 && (
              <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
                <h2 className="text-2xl font-bold text-fg mb-4">How to Perform</h2>
                <ol className="space-y-4">
                  {exercise.stepByStep.map((step: string, idx: number) => (
                    <li key={idx} className="flex gap-4">
                      <span className="flex-shrink-0 w-8 h-8 bg-action-fill text-on-action rounded-full flex items-center justify-center font-semibold">
                        {idx + 1}
                      </span>
                      <p className="text-fg pt-1">{step}</p>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Breathing & Tempo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {exercise.breathingTechnique && (
                <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
                  <h3 className="font-bold text-lg text-fg mb-2">Breathing Technique</h3>
                  <p className="text-fg">{exercise.breathingTechnique}</p>
                </section>
              )}
              {exercise.tempo && (
                <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
                  <h3 className="font-bold text-lg text-fg mb-2">Tempo</h3>
                  <p className="text-fg font-mono text-lg">{exercise.tempo}</p>
                </section>
              )}
            </div>

            {/* Common Mistakes */}
            {exercise.commonMistakes && exercise.commonMistakes.length > 0 && (
              <section className="bg-caution/10 border border-caution/50 rounded-2xl shadow-sm p-6">
                <h2 className="text-2xl font-bold text-caution mb-4">Common Mistakes</h2>
                <ul className="space-y-3">
                  {exercise.commonMistakes.map((mistake: string, idx: number) => (
                    <li key={idx} className="flex gap-3 text-caution">
                      <span className="font-bold">•</span>
                      <span>{mistake}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Injury Risks */}
            {exercise.injuryRisks && exercise.injuryRisks.length > 0 && (
              <section className="bg-danger/10 border border-danger/50 rounded-2xl shadow-sm p-6">
                <h2 className="text-2xl font-bold text-danger mb-4">Injury Risks</h2>
                <ul className="space-y-3">
                  {exercise.injuryRisks.map((risk: string, idx: number) => (
                    <li key={idx} className="flex gap-3 text-danger">
                      <span className="font-bold">•</span>
                      <span>{risk}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Video */}
            {exercise.videos?.demoVideo && (
              <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
                <h2 className="text-2xl font-bold text-fg mb-4">Video Demo</h2>
                {youtubeEmbedUrl(exercise.videos.demoVideo) ? (
                  <div className="aspect-video bg-surface rounded-lg overflow-hidden">
                    <iframe
                      width="100%"
                      height="100%"
                      src={youtubeEmbedUrl(exercise.videos.demoVideo)!}
                      title={exercise.name}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <a
                    href={exercise.videos.demoVideo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-action hover:underline"
                  >
                    Watch Video →
                  </a>
                )}
              </section>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Equipment */}
            {exercise.equipment && exercise.equipment.length > 0 && (
              <div className="bg-surface rounded-2xl border border-line shadow-sm p-6">
                <h3 className="font-bold text-lg text-fg mb-3">Equipment</h3>
                <div className="space-y-2">
                  {exercise.equipment.map((eq: string) => (
                    <div key={eq} className="flex items-center gap-2 text-fg">
                      <Dumbbell className="w-4 h-4 text-muted" aria-hidden="true" />
                      <span className="capitalize">{eq.replace(/_/g, ' ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Location */}
            <div className="bg-surface rounded-2xl border border-line shadow-sm p-6">
              <h3 className="font-bold text-lg text-fg mb-3">Location</h3>
              <div className="inline-block bg-info/10 text-info px-3 py-1 rounded-full text-sm font-medium capitalize">
                {exercise.location}
              </div>
            </div>

            {/* Benefits */}
            {exercise.benefits && Object.values(exercise.benefits).some((v) => v) && (
              <div className="bg-success/10 border border-success/50 rounded-2xl shadow-sm p-6">
                <h3 className="font-bold text-lg text-success mb-3">Benefits</h3>
                <ul className="space-y-2 text-sm text-success">
                  {exercise.benefits.muscleGrowth && <li>• Muscle Growth</li>}
                  {exercise.benefits.fatLoss && <li>• Fat Loss</li>}
                  {exercise.benefits.posture && <li>• Posture</li>}
                  {exercise.benefits.mobility && <li>• Mobility</li>}
                  {exercise.benefits.rehab && <li>• Rehabilitation</li>}
                  {exercise.benefits.sportsPerformance && <li>• Sports Performance</li>}
                </ul>
              </div>
            )}

            {/* Medical Flags */}
            {exercise.medicalFlags && (
              <div className="bg-surface rounded-2xl border border-line shadow-sm p-6 space-y-4">
                {exercise.medicalFlags.notRecommendedFor && exercise.medicalFlags.notRecommendedFor.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-danger mb-2">Not Recommended For:</h4>
                    <ul className="text-sm text-fg space-y-1">
                      {exercise.medicalFlags.notRecommendedFor.map((condition: string, idx: number) => (
                        <li key={idx}>• {condition}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {exercise.medicalFlags.safeFor && exercise.medicalFlags.safeFor.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-success mb-2">Safe For:</h4>
                    <ul className="text-sm text-fg space-y-1">
                      {exercise.medicalFlags.safeFor.map((group: string, idx: number) => (
                        <li key={idx}>• {group}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Exercise Alternatives */}
            <ExerciseAlternatives slug={slug} alternatives={alternatives} />

            {/* Related Exercises */}
            {allExercises && <RelatedExercises currentExercise={exercise} allExercises={allExercises} />}
          </div>
        </div>
      </div>
    </div>
  )
}
