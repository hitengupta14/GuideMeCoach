import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/get-current-user'
import AdminFrame from '@/components/admin/AdminFrame'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getCurrentUser()

  if (!user) {
    redirect('/auth/login?redirect=%2Fadmin')
  }

  if (!user.isAdmin) {
    redirect('/today?error=not_admin')
  }

  return <AdminFrame user={user}>{children}</AdminFrame>
}
