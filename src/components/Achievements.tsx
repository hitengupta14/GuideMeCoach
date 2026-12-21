'use client'

import { useCallback, useEffect, useState } from 'react'
import { Award, Dumbbell, Flame, Scale, Trophy } from 'lucide-react'
import { csrfFetch } from '@/lib/csrf-client'

interface Badge {
  id: string
  name: string
  description: string
  icon: string
  criteria: {
    type: string
    value: number
  }
  earned: boolean
  earnedAt?: string
}

interface AchievementsProps {
  userId: string
}

const getBadgeIcon = (badge: Badge) => {
  switch (badge.criteria.type) {
    case 'weight_loss':
      return Scale
    case 'days_streak':
      return Flame
    case 'workout_count':
      return Dumbbell
    case 'milestone':
      return Trophy
    default:
      return Award
  }
}

export default function Achievements({ userId }: AchievementsProps) {
  const [badges, setBadges] = useState<Badge[]>([])
  const [loading, setLoading] = useState(true)

  const fetchBadges = useCallback(async () => {
    setLoading(true)
    try {
      // First check for new badges
      await csrfFetch('/api/badges/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })

      // Then fetch all badges
      const response = await fetch(`/api/badges/check?userId=${userId}`)
      const data = await response.json()
      setBadges(data)
    } catch (error) {
      console.error('Error fetching badges:', error)
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchBadges()
  }, [fetchBadges])

  if (loading) {
    return <div className="text-center py-8">Loading achievements...</div>
  }

  const earnedBadges = badges.filter((b) => b.earned)
  const lockedBadges = badges.filter((b) => !b.earned)

  return (
    <div className="space-y-8">
      {/* Earned Badges */}
      <div>
        <h2 className="text-2xl font-bold text-fg mb-4">Your Achievements</h2>
        {earnedBadges.length === 0 ? (
          <p className="text-muted">Complete workouts to earn your first badge!</p>
        ) : (
          <div className="grid md:grid-cols-4 gap-4">
            {earnedBadges.map((badge) => {
              const Icon = getBadgeIcon(badge)
              return (
                <div
                  key={badge.id}
                  className="rounded-lg p-6 border-2 border-caution/50 text-center shadow-lg"
                >
                  <div className="mb-3 flex items-center justify-center">
                    <div className="h-12 w-12 rounded-full bg-caution/10 text-caution flex items-center justify-center">
                      <Icon className="w-6 h-6" aria-hidden="true" />
                    </div>
                  </div>
                  <h3 className="font-bold text-fg mb-2">{badge.name}</h3>
                  <p className="text-sm text-fg">{badge.description}</p>
                  <p className="text-xs text-success font-semibold mt-3">Unlocked</p>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Locked Badges */}
      <div>
        <h2 className="text-2xl font-bold text-fg mb-4">Unlock Next</h2>
        <div className="grid md:grid-cols-4 gap-4">
          {lockedBadges.slice(0, 4).map((badge) => {
            const Icon = getBadgeIcon(badge)
            return (
              <div
                key={badge.id}
                className="bg-raised rounded-lg p-6 border-2 border-line text-center opacity-60"
              >
                <div className="mb-3 flex items-center justify-center">
                  <div className="h-12 w-12 rounded-full bg-raised text-muted flex items-center justify-center">
                    <Icon className="w-6 h-6" aria-hidden="true" />
                  </div>
                </div>
                <h3 className="font-bold text-muted mb-2">{badge.name}</h3>
                <p className="text-sm text-muted mb-3">{badge.description}</p>
                <p className="text-xs text-muted font-semibold">
                  {badge.criteria.type === 'workout_count' &&
                    `Complete ${badge.criteria.value} workouts`}
                  {badge.criteria.type === 'days_streak' &&
                    `${badge.criteria.value} day streak`}
                  {badge.criteria.type === 'weight_loss' &&
                    `Lose ${badge.criteria.value} kg`}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
