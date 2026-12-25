'use client'

/**
 * Chart.js with the pieces the app uses, registered once. Import charts from
 * '@/components/charts' instead: that loads this module only when a chart is on screen (PERF-04).
 */
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, Filler)

export { Line, Bar } from 'react-chartjs-2'
