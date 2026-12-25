'use client'

import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui'

/**
 * Line and Bar charts, loaded on demand (PERF-04). Chart.js is about 60 KB compressed, so it
 * stays out of the first load of every page and arrives when a chart first renders, with a
 * placeholder of the chart's height meanwhile.
 */
const placeholder = () => <Skeleton className="h-full min-h-48 w-full" />

export const Line = dynamic(() => import('./ChartJs').then((m) => m.Line), { ssr: false, loading: placeholder })
export const Bar = dynamic(() => import('./ChartJs').then((m) => m.Bar), { ssr: false, loading: placeholder })
