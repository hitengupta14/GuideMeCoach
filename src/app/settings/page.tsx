import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { notificationPreferences } from '@/db/schema'
import { Prefetched } from '@/components/Prefetched'
import { toNotificationPrefs } from '@/lib/notification-prefs'
import { sessionUserId } from '@/lib/session-user'
import SettingsClient from './SettingsClient'

/** Notification choices arrive with the page (PERF-04); SettingsClient is the page itself. */
export default async function SettingsPage() {
  const userId = await sessionUserId()
  // Read only: a person with no saved row yet is left to the page, whose request creates it.
  const load = async () => {
    const [row] = await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId!)).limit(1)
    if (!row) throw new Error('No saved preferences yet')
    return toNotificationPrefs(row)
  }
  return (
    <Prefetched queries={userId ? [{ queryKey: ['notification-preferences'], load }] : []}>
      <SettingsClient />
    </Prefetched>
  )
}
