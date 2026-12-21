'use client'

import { useTheme } from '@/components/ThemeProvider'
import { colors } from '@/design/tokens'

/** Chart colours from the design tokens, so charts follow light and dark like everything else. */
export function useChartTheme() {
  const { theme } = useTheme()
  const c = colors[theme === 'dark' ? 'dark' : 'light']
  const alpha = (hex: string, a: number) => {
    const n = parseInt(hex.replace('#', ''), 16)
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
  }
  return {
    alpha,
    series: [c['action-fill'], c.info, c.success, c.caution, c.danger, c.muted],
    primary: c['action-fill'],
    secondary: c.info,
    // Axis text, grid lines and tooltips for Chart.js options.
    scale: {
      ticks: { color: c.muted },
      grid: { color: alpha(c.line, 0.8) },
      border: { color: c.line },
    },
    legend: { labels: { color: c.fg } },
  }
}
