'use client'

import { useEffect, useState } from 'react'
import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
)

export default function UserGrowthChart() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const fetchGrowthData = async () => {
    try {
      const response = await fetch('/api/admin/analytics/user-growth')
      const result = await response.json()
      
      setData({
        labels: result.labels,
        datasets: [
          {
            label: 'Total Users',
            data: result.totalUsers,
            borderColor: 'rgb(59, 130, 246)',
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            fill: true,
            tension: 0.4,
          },
          {
            label: 'Active Users',
            data: result.activeUsers,
            borderColor: 'rgb(34, 197, 94)',
            backgroundColor: 'rgba(34, 197, 94, 0.1)',
            fill: true,
            tension: 0.4,
          },
        ],
      })
    } catch (error) {
      console.error('Failed to fetch growth data:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchGrowthData()
  }, [])

  if (loading) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          User Growth (30 Days)
        </h2>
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
        position: 'top' as const,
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
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        User Growth (30 Days)
      </h2>
      <div className="h-64">
        {data && <Line data={data} options={options} aria-label="Line chart of total and active users per day for the last 30 days" />}
      </div>
    </div>
  )
}
