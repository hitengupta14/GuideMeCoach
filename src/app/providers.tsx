'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { Toaster } from 'react-hot-toast'
import { ThemeProvider } from '@/components/ThemeProvider'
import { ErrorReporting } from '@/components/ErrorReporting'
import { PlanProvider } from '@/context/PlanContext'
import { ConfirmProvider } from '@/components/ui/Confirm'

export function Providers({
  children,
  initialQueries = [],
}: {
  children: React.ReactNode
  /** Answers the server already has, such as the session (lib/session-user.ts). */
  initialQueries?: [queryKey: readonly unknown[], data: unknown][]
}) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,        // 5 minutes (was 1 min) - balance freshness with performance
        gcTime: 10 * 60 * 1000,          // 10 minutes (was 5 min) - keep cached data longer
        refetchOnWindowFocus: false,     // Prevent unnecessary refetches on tab focus
        refetchOnMount: false,           // Don't refetch if data is fresh
        refetchOnReconnect: true,        // Refetch when network reconnects
        retry: 1,                        // Retry failed requests once
      },
    },
    })
    // The same cache entries the hooks fill, so the first page needs no request for them.
    for (const [key, data] of initialQueries) client.setQueryData(key, data)
    return client
  })

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <PlanProvider>
          <ConfirmProvider>
            {children}
            <ErrorReporting />
            {/* The one toast region. Toasts confirm small actions; payment and safety messages stay on the page. */}
            <Toaster
              position="top-center"
              toastOptions={{
                className: '!rounded-panel !border !border-line !bg-raised !text-fg !shadow-xl',
                success: { iconTheme: { primary: 'rgb(var(--c-success))', secondary: 'rgb(var(--c-raised))' } },
                error: { iconTheme: { primary: 'rgb(var(--c-danger))', secondary: 'rgb(var(--c-raised))' } },
              }}
            />
          </ConfirmProvider>
        </PlanProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
