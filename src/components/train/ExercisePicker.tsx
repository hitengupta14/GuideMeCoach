'use client'

import { useEffect, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Check, Heart, Plus, Search } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button, EmptyState, ErrorState, Field, Select, Skeleton, TextInput } from '@/components/ui'

export type PickerExercise = {
  id: string
  name: string
  category: string
  difficulty: string
}

const PAGE_SIZE = 24

type Page = { items: PickerExercise[]; total: number; page: number }

/**
 * Search the exercise library on the server, a page at a time (UX-08: the old picker
 * downloaded and drew all 536 exercises).
 */
export function ExercisePicker({
  selectedIds,
  onToggle,
  onFavorite,
  isFavorite,
}: {
  selectedIds: Set<string>
  onToggle: (exercise: PickerExercise) => void
  onFavorite?: (exercise: PickerExercise) => void
  isFavorite?: (exerciseId: string) => boolean
}) {
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [category, setCategory] = useState('')
  const [difficulty, setDifficulty] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const query = useInfiniteQuery({
    queryKey: ['exercise-picker', debounced, category, difficulty],
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<Page> => {
      const params = new URLSearchParams({ page: String(pageParam), limit: String(PAGE_SIZE) })
      if (debounced) params.set('search', debounced)
      if (category) params.set('category', category)
      if (difficulty) params.set('difficulty', difficulty)
      const response = await fetch(`/api/exercises?${params}`)
      if (!response.ok) throw new Error('Request failed')
      const data = await response.json()
      return { items: data.items ?? data.exercises ?? [], total: Number(data.total) || 0, page: Number(data.page) || pageParam }
    },
    getNextPageParam: (last) => (last.page * PAGE_SIZE < last.total ? last.page + 1 : undefined),
  })

  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  const total = query.data?.pages[0]?.total ?? 0

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_12rem]">
        <Field label="Search exercises">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <TextInput type="search" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
        </Field>
        <Field label="Type">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All types</option>
            <option value="strength">Strength</option>
            <option value="cardio">Cardio</option>
            <option value="mobility">Mobility</option>
            <option value="rehab">Rehab</option>
          </Select>
        </Field>
        <Field label="Level">
          <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="">All levels</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </Select>
        </Field>
      </div>

      {query.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState onRetry={() => query.refetch()} retrying={query.isFetching}>
          The exercise list could not be loaded.
        </ErrorState>
      ) : items.length === 0 ? (
        <EmptyState title="No exercises match">Try another word, or clear the filters.</EmptyState>
      ) : (
        <>
          <p className="tabular text-sm text-muted" role="status">
            {total} {total === 1 ? 'exercise' : 'exercises'}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((exercise) => {
              const selected = selectedIds.has(exercise.id)
              return (
                <li
                  key={exercise.id}
                  className={cn(
                    'flex items-start gap-2 rounded-panel border p-3',
                    selected ? 'border-action-fill bg-action-fill/10' : 'border-line bg-surface'
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onToggle(exercise)}
                    className="flex min-h-11 flex-1 items-start gap-3 rounded-control text-left"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                        selected ? 'border-transparent bg-action-fill text-on-action' : 'border-border-strong text-muted'
                      )}
                    >
                      {selected ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold text-fg">{exercise.name}</span>
                      <span className="block text-sm capitalize text-muted">
                        {exercise.category}, {exercise.difficulty}
                      </span>
                    </span>
                  </button>
                  {onFavorite && (
                    <button
                      type="button"
                      onClick={() => onFavorite(exercise)}
                      aria-pressed={isFavorite?.(exercise.id) ?? false}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-fg"
                    >
                      <Heart
                        className={isFavorite?.(exercise.id) ? 'h-5 w-5 fill-action text-action' : 'h-5 w-5'}
                        aria-hidden="true"
                      />
                      <span className="sr-only">Save {exercise.name}</span>
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {query.hasNextPage && (
            <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
              Show more
            </Button>
          )}
        </>
      )}
    </div>
  )
}
