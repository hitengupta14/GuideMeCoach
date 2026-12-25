'use client'

import { Fragment, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Exercise } from '@/db/schema'
import { ExerciseCard } from '@/components/ExerciseCard'
import { FilterSidebar } from '@/components/FilterSidebar'
import { LoadingSkeleton, ErrorState, EmptyState } from '@/components/LoadingStates'
import { Button, Dialog, PageHeader } from '@/components/ui'
import { Search, SlidersHorizontal } from 'lucide-react'

async function fetchExercises(filters: Record<string, string | null>, search: string, page: number, limit: number) {
  const params = new URLSearchParams()

  Object.entries(filters).forEach(([key, value]) => {
    if (value) {
      params.append(key, value)
    }
  })

  if (search.trim()) {
    params.append('search', search.trim())
  }

  params.append('page', String(page))
  params.append('limit', String(limit))

  const response = await fetch(`/api/exercises?${params.toString()}`)
  if (!response.ok) {
    throw new Error('Failed to fetch exercises')
  }
  return response.json()
}

type ExercisesResponse = {
  items: Exercise[]
  exercises: Exercise[]
  total: number
  page: number
  limit: number
}

export default function ExercisesClientPage(props: { initialData?: ExercisesResponse }) {
  const initialData = props.initialData
  const [mounted, setMounted] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filters, setFilters] = useState<{
    category: string | null
    difficulty: string | null
    equipment: string | null
    location: string | null
  }>({
    category: null,
    difficulty: null,
    equipment: null,
    location: null,
  })

  const [page, setPage] = useState(initialData?.page || 1)
  const [limit, setLimit] = useState(initialData?.limit || 20)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Debounce search to avoid firing requests on every keypress
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300)
    return () => clearTimeout(timer)
  }, [searchTerm])

  const { data, isLoading, error } = useQuery({
    queryKey: ['exercises', filters, debouncedSearch, page, limit],
    queryFn: () => fetchExercises(filters, debouncedSearch, page, limit),
    enabled: mounted,
    placeholderData: (previousData) => previousData,
  })

  const resolved = (data ?? initialData) as ExercisesResponse | undefined

  const handleFilterChange = (key: string, value: string | null) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
    }))
    setPage(1)
  }

  const items = resolved?.items || []
  const total = resolved?.total ?? 0
  const showLoading = (!mounted && !initialData) || (mounted && isLoading && !resolved)
  const hasActiveFilters = Object.values(filters).some((v) => v)

  return (
    <div className="container py-6 sm:py-8">
      <PageHeader title="Exercise library" description="Search by name, or filter by equipment, difficulty and where you train." />

      {/* Search, with Filters beside it on phones and tablets (the sidebar holds them on desktop). */}
      <div className="mt-5 mb-6 flex items-stretch gap-3">
        <div className="relative min-w-0 flex-1 lg:max-w-2xl">
          <input
            type="search"
            aria-label="Search exercises"
            placeholder="Search exercises by name..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
            className="h-12 w-full rounded-xl border-2 border-line bg-surface pl-11 pr-4 text-base text-fg shadow-sm transition-colors hover:border-action-fill/40"
          />
          <Search className="absolute left-3.5 top-3.5 h-5 w-5 text-muted" aria-hidden="true" />
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-4 font-medium text-fg shadow-sm transition lg:hidden"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>Filters</span>
          {hasActiveFilters && <span className="h-2 w-2 rounded-full bg-action-fill" aria-label="(some on)" />}
        </button>
      </div>

        {/* Main Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Sidebar */}
          <div className="hidden lg:block lg:col-span-1">
            <FilterSidebar 
              filters={filters as any} 
              onFilterChange={handleFilterChange} 
            />
          </div>

          {/* Grid */}
          <div className="lg:col-span-3">
            <h2 className="sr-only">Exercises</h2>
            {showLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <LoadingSkeleton key={i} type="card" />
                ))}
              </div>
            ) : error ? (
              <ErrorState 
                title="Failed to load exercises"
                message="We couldn't fetch the exercises. Please check your connection and try again."
                action={{
                  label: 'Retry',
                  onClick: () => window.location.reload()
                }}
              />
            ) : items.length === 0 ? (
              <EmptyState 
                title="No exercises found"
                message="Try adjusting your filters or search term"
                icon=""
              />
            ) : (
              <>
                <p className="mb-4 text-sm text-muted" aria-live="polite">
                  Showing {items.length} of {total} exercises
                </p>

                {/* Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {items.map((exercise: Exercise) => (
                    <ExerciseCard key={exercise.id} exercise={exercise} />
                  ))}
                </div>

                {/* Pages */}
                <nav aria-label="Pages" className="mt-8 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      className="min-h-11 rounded-lg border-2 border-line px-4 font-medium text-fg transition-all hover:border-action-fill hover:bg-action-fill/10 disabled:opacity-50"
                      disabled={page <= 1}
                      onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0 }) }}
                    >
                      Previous
                    </button>
                    <span className="px-2 font-semibold text-fg">Page {page} of {Math.max(1, Math.ceil(total / limit))}</span>
                    <button
                      className="min-h-11 rounded-lg border-2 border-line px-4 font-medium text-fg transition-all hover:border-action-fill hover:bg-action-fill/10 disabled:opacity-50"
                      disabled={page * limit >= total}
                      onClick={() => { setPage((p) => p + 1); window.scrollTo({ top: 0 }) }}
                    >
                      Next
                    </button>
                  </div>
                  <select
                    aria-label="Exercises per page"
                    className="min-h-11 rounded-lg border-2 border-line bg-surface px-3 text-fg"
                    value={limit}
                    onChange={(e) => {
                      setLimit(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    {[12, 20, 30, 50].map((n) => (
                      <option key={n} value={n}>{n} per page</option>
                    ))}
                  </select>
                </nav>
              </>
            )}
          </div>
        </div>

      {/* Mobile filters, in the shared dialog (focus trap, Escape, loads when first opened). */}
      <Dialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filters"
        footer={
          hasActiveFilters ? (
            <Button
              variant="secondary"
              onClick={() => {
                handleFilterChange('category', null)
                handleFilterChange('difficulty', null)
                handleFilterChange('equipment', null)
                handleFilterChange('location', null)
              }}
            >
              Clear all
            </Button>
          ) : undefined
        }
      >
        <FilterSidebar
          filters={filters as any}
          onFilterChange={handleFilterChange}
          sticky={false}
          className="shadow-none border-0 p-0"
        />
      </Dialog>
    </div>
  )
}
