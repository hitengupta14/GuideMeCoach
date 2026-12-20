'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { Toaster } from 'react-hot-toast'
import { ThemeProvider } from '@/components/ThemeProvider'
import { ErrorReporting } from '@/components/ErrorReporting'
import { PlanProvider } from '@/context/PlanContext'

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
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
  }))

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <PlanProvider>
          {children}
          <ErrorReporting />
          <Toaster
            position="top-center"
            toastOptions={{ className: '!bg-white !text-gray-900 dark:!bg-gray-800 dark:!text-white' }}
          />
        </PlanProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
