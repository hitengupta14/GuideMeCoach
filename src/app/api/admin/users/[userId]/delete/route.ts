import { db } from '@/db'
import { adminActivityLogs } from '@/db/schema'
import { eraseAccount, eraseAccountPermanently } from '@/lib/account-deletion'
import { NextRequest, NextResponse } from 'next/server'
import { assertCanActOn, requireAdmin } from '@/lib/admin-auth'

export async function POST(request: NextRequest, props: { params: Promise<{ userId: string }> }) {
  const params = await props.params;
  try {
    const admin = await requireAdmin(request, { permission: 'canManageUsers' })
    if (admin instanceof NextResponse) return admin
    const denied = await assertCanActOn(admin, params.userId)
    if (denied) return denied
    const { userId, adminRole } = admin

    const { reason = 'No reason provided', type = 'soft' } = await request.json()
    
    // type can be 'soft' (mark deleted but keep data) or 'hard' (full deletion)

    if (params.userId === userId) {
      return NextResponse.json({ error: 'You cannot delete your own account via this endpoint' }, { status: 400 })
    }

    if (type !== 'soft' && type !== 'hard') {
      return NextResponse.json({ error: 'Invalid delete type' }, { status: 400 })
    }

    if (type === 'hard' && adminRole !== 'super_admin') {
      return NextResponse.json({ error: 'Hard delete requires super_admin' }, { status: 403 })
    }
    
    const { storedVideoFiles } =
      type === 'hard' ? await eraseAccountPermanently(params.userId) : await eraseAccount(params.userId, reason)

    // Log the action
    await db.insert(adminActivityLogs).values({
      adminId: userId,
      action: type === 'hard' ? 'user_hard_deleted' : 'user_soft_deleted',
      targetType: 'user',
      targetId: params.userId,
      metadata: { reason, type, storedVideoFiles },
    })

    return NextResponse.json(
      { success: true, message: `User ${type === 'hard' ? 'permanently ' : ''}deleted successfully` },
      { status: 200 }
    )
  } catch (error) {
    console.error('Delete user error:', error)
    return NextResponse.json(
      { error: 'Failed to delete user' },
      { status: 500 }
    )
  }
}
