import 'server-only'

import type { ReactNode } from 'react'
import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query'

export type Prefetch = { queryKey: readonly unknown[]; load: () => Promise<unknown> }

/**
 * Renders a client page with some of its React Query answers already in place, so its main content
 * arrives with the HTML instead of after the JavaScript loads and fetches it (PERF-04). The page
 * keeps its own queries: they refresh as before, and if a load here fails the page fetches the data
 * itself and shows its usual loading and error states. Each load must return exactly what the
 * page's queryFn would.
 */
export async function Prefetched({ queries, children }: { queries: Prefetch[]; children: ReactNode }) {
  const queryClient = new QueryClient()
  await Promise.all(
    queries.map(async ({ queryKey, load }) => {
      try {
        // Plain JSON, the same shape a fetch would give (dates as strings).
        queryClient.setQueryData(queryKey, JSON.parse(JSON.stringify(await load())))
      } catch {
        // Left to the page.
      }
    })
  )
  return <HydrationBoundary state={dehydrate(queryClient)}>{children}</HydrationBoundary>
}
