'use client'

import { useCallback, useEffect, useState } from 'react'
import { Line } from 'react-chartjs-2'
import { useAPIError } from '@/hooks/useAPIError'
import { apiWrapper } from '@/lib/api-wrapper'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend)

export default function AIRequestsChart() {
  const { handleError } = useAPIError()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const fetchAIData = useCallback(async () => {
    setLoading(true)
    const { data: result, error } = await apiWrapper.get<{ labels: string[], counts: number[] }>('/api/admin/analytics/ai-requests')

    if (error) {
      await handleError(error)
      setLoading(false)
      return
    }

    if (result) {
      setData({
        labels: result.labels,
        datasets: [
          {
            label: 'AI Requests',
            data: result.counts,
            borderColor: 'rgb(147, 51, 234)',
            backgroundColor: 'rgba(147, 51, 234, 0.1)',
            fill: true,
            tension: 0.4,
          },
        ],
      })
    }
    setLoading(false)
  }, [handleError])

  useEffect(() => {
    fetchAIData()
  }, [fetchAIData])

  if (loading) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          AI Requests (30 Days)
        </h3>
        <div className="h-64 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    )
  }

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
    },
    scales: {
      y: {
        beginAtZero: true,
      },
    },
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        AI Requests (30 Days)
      </h3>
      <div className="h-64">
        {data && <Line data={data} options={options} aria-label="Line chart of AI requests per day" />}
      </div>
    </div>
  )
}
