'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { useSession } from '@/hooks/useSession'
import { csrfFetch } from '@/lib/csrf-client'

/**
 * The signed-in person's saved exercises, shared by every exercise card and the Train picker,
 * so each heart shows the real state and saving or removing updates all of them at once.
 */
export function useFavorites() {
  const { user } = useSession({ required: false })
  const queryClient = useQueryClient()
  const key = ['favorites', user?.id]

  const query = useQuery({
    queryKey: key,
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const res = await fetch(`/api/users/${user!.id}/favorites`, { credentials: 'include' })
      if (!res.ok) throw new Error('Saved exercises did not load')
      const rows = (await res.json()) as Array<{ exerciseId: string }>
      return rows.map((r) => r.exerciseId)
    },
  })
  const ids = new Set(query.data ?? [])

  const mutation = useMutation({
    mutationFn: async ({ exerciseId, save }: { exerciseId: string; name: string; save: boolean }) => {
      const res = await csrfFetch(`/api/users/${user!.id}/favorites`, {
        method: save ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exerciseId }),
      })
      // Saving something already saved is the outcome the person wanted.
      if (!res.ok && !(save && res.status === 409)) throw new Error('Request failed')
    },
    onSuccess: (_data, { exerciseId, name, save }) => {
      queryClient.setQueryData<string[]>(key, (prev = []) =>
        save ? Array.from(new Set([...prev, exerciseId])) : prev.filter((id) => id !== exerciseId)
      )
      queryClient.invalidateQueries({ queryKey: ['favorite-exercises'] })
      toast.success(save ? `${name} saved.` : `${name} removed from saved.`)
    },
    onError: (_error, { name, save }) => {
      toast.error(save ? `${name} could not be saved.` : `${name} could not be removed.`)
    },
  })

  return {
    signedIn: Boolean(user?.id),
    isFavorite: (exerciseId: string) => ids.has(exerciseId),
    toggle: (exerciseId: string, name: string) => {
      if (!user?.id) {
        toast.error('Log in to save exercises.')
        return
      }
      mutation.mutate({ exerciseId, name, save: !ids.has(exerciseId) })
    },
    pendingId: mutation.isPending ? mutation.variables?.exerciseId : undefined,
  }
}
