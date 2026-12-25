'use client'

import { useEffect, useState } from 'react'
import { Bar } from '@/components/charts'

export default function WorkoutAnalytics() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const fetchWorkoutData = async () => {
    try {
      const response = await fetch('/api/admin/analytics/workouts')
      const result = await response.json()
      
      setData({
        labels: result.labels,
        datasets: [
          {
            label: 'Workouts per Day',
            data: result.counts,
            backgroundColor: 'rgba(59, 130, 246, 0.5)',
            borderColor: 'rgb(59, 130, 246)',
            borderWidth: 1,
          },
        ],
      })
    } catch (error) {
      console.error('Failed to fetch workout data:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchWorkoutData()
  }, [])

  if (loading) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Workout Activity (7 Days)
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
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        Workout Activity (7 Days)
      </h2>
      <div className="h-64">
        {data && <Bar data={data} options={options} aria-label="Bar chart of workouts logged" />}
      </div>
    </div>
  )
}
