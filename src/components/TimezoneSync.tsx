'use client'

import { useEffect } from 'react'
import { csrfFetch } from '@/lib/csrf-client'

/**
 * Sends the browser's time zone once per tab session, so streaks, weeks and reminders use the
 * person's own day (WRK-05). Signed-out visitors get a 401, which is ignored.
 */
export default function TimezoneSync() {
  useEffect(() => {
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
  }, [])
  return null
}
