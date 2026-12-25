'use client'

import Link from 'next/link'
import Image from 'next/image'
import { Exercise } from '@/db/schema'
import { Heart } from 'lucide-react'
import { useFavorites } from '@/lib/hooks/useFavorites'

interface ExerciseCardProps {
  exercise: Exercise
  onFavoriteChange?: (isFavorite: boolean) => void
}

export function ExerciseCard({ exercise, onFavoriteChange }: ExerciseCardProps) {
  const favorites = useFavorites()
  const saved = favorites.isFavorite(exercise.id)

  const difficultyColors: Record<string, string> = {
    beginner: 'bg-success/10 text-success',
    intermediate: 'bg-caution/10 text-caution',
    advanced: 'bg-danger/10 text-danger',
  }

  const handleFavoriteClick = (e: React.MouseEvent) => {
    // The card is a link; the heart must not open the exercise.
    e.preventDefault()
    e.stopPropagation()
    favorites.toggle(exercise.id, exercise.name)
    onFavoriteChange?.(!saved)
  }

  return (
    <Link href={`/exercises/${exercise.slug}`}>
      <div className="bg-surface rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 cursor-pointer h-full overflow-hidden border border-line hover:border-action-fill/40">
        {/* Header with icon and category */}
        <div className="p-4 text-fg relative">
          <div className="flex items-start justify-between">
            {exercise.thumbnailUrl ? (
              <Image
                src={exercise.thumbnailUrl}
                alt={exercise.name}
                width={48}
                height={48}
                className="w-12 h-12 rounded-lg object-cover bg-surface"
                unoptimized
              />
            ) : (
              <span aria-hidden="true" />
            )}
            <div className="flex items-center gap-2">
              <span className={`px-2 py-1 rounded text-xs font-semibold ${difficultyColors[exercise.difficulty as string]}`}>
                {exercise.difficulty.charAt(0).toUpperCase() + exercise.difficulty.slice(1)}
              </span>
              <button
                type="button"
                onClick={handleFavoriteClick}
                disabled={favorites.pendingId === exercise.id}
                aria-pressed={saved}
                aria-label={saved ? `Remove ${exercise.name} from saved` : `Save ${exercise.name}`}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg disabled:opacity-50"
              >
                <Heart className={saved ? 'h-5 w-5 fill-action text-action' : 'h-5 w-5'} aria-hidden="true" />
              </button>
            </div>
          </div>
          <h3 className="text-lg font-bold mt-3">{exercise.name}</h3>
        </div>

        {/* Content */}
        <div className="p-4">
          {/* Equipment */}
          {exercise.equipment && exercise.equipment.length > 0 && (
            <div className="mb-3">
              <p className="text-xs text-muted uppercase tracking-wide mb-1 font-semibold">Equipment</p>
              <div className="flex flex-wrap gap-1">
                {exercise.equipment?.slice(0, 3).map((eq: string) => (
                  <span
                    key={eq}
                    className="inline-block bg-raised px-2 py-1 rounded text-xs text-fg font-medium"
                  >
                    {eq.replace(/_/g, ' ')}
                  </span>
                ))}
                {exercise.equipment && exercise.equipment.length > 3 && (
                  <span className="inline-block text-xs text-muted px-2">+{exercise.equipment.length - 3}</span>
                )}
              </div>
            </div>
          )}

          {/* Location */}
          <div className="mb-3">
            <p className="text-xs text-muted uppercase tracking-wide mb-1 font-semibold">Location</p>
            <span className="inline-block bg-action-fill/10 text-action px-2 py-1 rounded text-xs font-medium">
              {exercise.location}
            </span>
          </div>

          {/* Movement Pattern */}
          {exercise.movementPattern && exercise.movementPattern.length > 0 && (
            <div className="mb-3">
              <p className="text-xs text-muted uppercase tracking-wide mb-1 font-semibold">Movement</p>
              <div className="flex flex-wrap gap-1">
                {exercise.movementPattern.slice(0, 2).map((pattern: string) => (
                  <span
                    key={pattern}
                    className="inline-block bg-action-fill/10 text-action px-2 py-1 rounded text-xs font-medium"
                  >
                    {pattern}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Benefits */}
          {exercise.benefits && Object.values(exercise.benefits).some((v) => v) && (
            <div className="pt-3 border-t border-line">
              <p className="text-xs text-muted uppercase tracking-wide mb-1">Benefits</p>
              <p className="text-xs text-muted">
                {Object.entries(exercise.benefits)
                  .filter(([, v]) => v)
                  // muscleGrowth → "Muscle growth"
                  .map(([key]) => {
                    const words = key.replace(/([A-Z])/g, ' $1').trim().toLowerCase()
                    return words.charAt(0).toUpperCase() + words.slice(1)
                  })
                  .join(', ')}
              </p>
            </div>
          )}
        </div>

        {/* CTA */}
        <div className="px-4 py-3 bg-raised border-t border-line hover:bg-action-fill/10 transition-colors">
          <p className="text-action text-sm font-semibold">View Details →</p>
        </div>
      </div>
    </Link>
  )
}
