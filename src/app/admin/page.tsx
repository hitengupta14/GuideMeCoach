import DashboardStats from '@/components/admin/DashboardStats'
import UserGrowthChart from '@/components/admin/UserGrowthChart'
import ActivityFeed from '@/components/admin/ActivityFeed'
import SystemHealth from '@/components/admin/SystemHealth'
import { getDashboardStats } from '@/lib/admin-stats'

export default async function AdminDashboard() {
  const stats = await getDashboardStats()

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
          Admin Dashboard
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-2">
          Welcome back! Here's your system overview.
        </p>
      </div>

      <DashboardStats stats={stats} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <UserGrowthChart />
        <SystemHealth />
      </div>

      <ActivityFeed />
    </div>
  )
}
