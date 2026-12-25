'use client'

import { useEffect } from 'react'
import { csrfFetch } from '@/lib/csrf-client'
import { useSession } from '@/hooks/useSession'

/**
 * Sends the browser's time zone once per tab session, so streaks, weeks and reminders use the
 * person's own day (WRK-05). Only for someone signed in, so visitors send nothing; it runs again
 * after signing in.
 */
export default function TimezoneSync() {
  const { user } = useSession({ required: false })
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (!timezone || sessionStorage.getItem('tz-synced') === timezone) return
      csrfFetch('/api/user/timezone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timezone }),
      })
        .then((res) => {
          if (res.ok) sessionStorage.setItem('tz-synced', timezone)
        })
        .catch(() => {})
    } catch {
      // Storage or Intl unavailable: the stored zone (India by default) is used.
    }
  }, [userId])
  return null
}
