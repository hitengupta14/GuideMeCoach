'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Bookmark, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { useSession } from '@/hooks/useSession'
import { csrfFetch } from '@/lib/csrf-client'

interface Favorite {
  id: string
  exerciseId: string
  name: string
  category: string
  difficulty: string
  slug?: string
}

export default function FavoritesPage() {
  const { user, isLoading } = useSession({ required: true })
  const [favorites, setFavorites] = useState<Favorite[]>([])
  const [filter, setFilter] = useState('all')
  const queryClient = useQueryClient()

  const fetchFavorites = async (userId: string) => {
    try {
      const response = await fetch(`/api/users/${userId}/favorites`)
      const data = await response.json()
      setFavorites(data)
    } catch (error) {
      console.error('Error fetching favorites:', error)
    }
  }

  useEffect(() => {
    if (user) {
      fetchFavorites(user.id)
    }
  }, [user])

  const removeFavorite = async (favoriteId: string, exerciseId: string) => {
    if (!user?.id) return

    try {
      const response = await csrfFetch(`/api/users/${user.id}/favorites`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exerciseId }),
      })

      if (!response.ok) throw new Error('Request failed')
      setFavorites(favorites.filter((f) => f.id !== favoriteId))
      // Keep the hearts on exercise cards and in Train in step.
      queryClient.invalidateQueries({ queryKey: ['favorites'] })
      toast.success('Removed from saved.')
    } catch (error) {
      console.error('Error removing favorite:', error)
      toast.error('That exercise could not be removed. Try again.')
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-raised">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
          <p className="text-muted">Loading favorites...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-raised py-10 px-4">
      <div className="container">
        {/* Header */}
        <div className="bg-surface rounded-2xl shadow-sm border border-line p-6 sm:p-8 mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold text-fg">Saved Exercises</h1>
              <p className="text-muted mt-2">Your collection of favorite exercises ({favorites.length})</p>
            </div>
            <Link
              href="/today"
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-action-fill/40 bg-action-fill/10 text-action font-semibold hover:bg-action-fill/10 transition-colors"
            >
              ← Back to Today
            </Link>
          </div>
        </div>

        {favorites.length === 0 ? (
          <div className="bg-surface rounded-2xl shadow-sm border border-line p-10 sm:p-12 text-center">
            <div className="flex justify-center mb-4">
              <div className="h-16 w-16 rounded-full bg-action-fill/10 text-action flex items-center justify-center">
                <Bookmark className="w-8 h-8" aria-hidden="true" />
              </div>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-fg mb-3">No saved exercises yet</h2>
            <p className="text-muted text-base sm:text-lg mb-8">Start exploring exercises and build your personalized collection</p>
            <Link
              href="/exercises"
              className="inline-block px-8 py-4 text-on-action rounded-lg transition-all font-bold shadow-lg hover:shadow-xl bg-action-fill hover:bg-action-fill/90"
            >
              Browse Exercises →
            </Link>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {favorites.map((fav) => (
              <div key={fav.id} className="bg-surface rounded-2xl shadow-sm hover:shadow-md transition-all overflow-hidden border border-line hover:border-action-fill/40 group">
                <div className="p-6 bg-action-fill/10">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-xl font-bold text-fg group-hover:text-action transition-colors">{fav.name || fav.exerciseId}</h3>
                      <p className="text-sm text-muted mt-1 capitalize">{fav.category || 'Exercise'}</p>
                    </div>
                    <button
                      onClick={() => removeFavorite(fav.id, fav.exerciseId)}
                      className="text-danger hover:text-danger hover:bg-danger/10 p-2 rounded-full transition-colors ml-2 flex-shrink-0"
                      title="Remove from favorites"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`px-3 py-1 text-xs font-semibold rounded-full ${
                        fav.difficulty === 'beginner' ? 'bg-success/10 text-success' :
                        fav.difficulty === 'intermediate' ? 'bg-caution/10 text-caution' :
                        'bg-danger/10 text-danger'
                      }`}>
                        {fav.difficulty || 'Unknown'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-line">
                  <Link
                    href={`/exercises/${fav.slug || fav.name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '')}`}
                    className="inline-block w-full text-center px-4 py-3 text-on-action rounded-lg transition-all font-bold shadow-md hover:shadow-lg bg-action-fill hover:bg-action-fill/90"
                  >
                    View Exercise →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
