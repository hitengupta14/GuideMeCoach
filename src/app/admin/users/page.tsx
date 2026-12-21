import { db } from '@/db'
import { users, workoutSessions } from '@/db/schema'
import { sql, eq, gte, desc, or, like, and } from 'drizzle-orm'
import UserManagementTable from '@/components/admin/UserManagementTable'
import { daysAgo } from '@/lib/dates'

interface SearchParams {
  search?: string
  filter?: string
  page?: string
}

export default async function UsersPage(
  props: {
    searchParams: Promise<SearchParams>
  }
) {
  const searchParams = await props.searchParams;
  const search = searchParams.search || ''
  const filter = searchParams.filter || 'all'
  const page = parseInt(searchParams.page || '1')
  const pageSize = 20

  // Build where conditions
  const whereConditions = []

  if (search) {
    whereConditions.push(
      or(
        like(users.email, `%${search}%`),
        like(users.name, `%${search}%`)
      )
    )
  }

  // Apply additional filters
  switch (filter) {
    case 'premium':
      whereConditions.push(eq(users.isPremium, true))
      whereConditions.push(eq(users.status, 'active'))
      break
    case 'admin':
      whereConditions.push(eq(users.isAdmin, true))
      break
    case 'unverified':
      whereConditions.push(eq(users.emailVerified, false))
      break
    case 'blocked':
      whereConditions.push(eq(users.status, 'blocked'))
      break
    case 'deleted':
      whereConditions.push(eq(users.status, 'deleted'))
      break
  }

  // Execute query
  let allUsers: any[] = []
  if (whereConditions.length > 0) {
    allUsers = await db
      .select()
      .from(users)
      .where(and(...whereConditions))
      .orderBy(desc(users.createdAt))
  } else {
    allUsers = await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt))
  }

  // Get total count
  const totalUsers = allUsers.length

  // Paginate
  const startIndex = (page - 1) * pageSize
  const paginatedUsers = allUsers.slice(startIndex, startIndex + pageSize)

  // Get activity stats for each user
  const thirtyDaysAgo = daysAgo(30)
  const usersWithStats = await Promise.all(
    paginatedUsers.map(async (user) => {
      const workoutCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(workoutSessions)
        .where(
          sql`${workoutSessions.userId} = ${user.id} AND ${workoutSessions.completedAt} >= ${thirtyDaysAgo}`
        )

      return {
        ...user,
        recentWorkouts: workoutCount[0]?.count || 0,
      }
    })
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
          User Management
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-2">
          Manage users, subscriptions, and access.
        </p>
      </div>

      <UserManagementTable
        users={usersWithStats}
        totalUsers={totalUsers}
        currentPage={page}
        pageSize={pageSize}
        searchTerm={search}
        filter={filter}
      />
    </div>
  )
}
