import { Prefetched } from '@/components/Prefetched'
import { sessionUserId } from '@/lib/session-user'
import { todayFor } from '@/lib/today'
import TodayClient from './TodayClient'

/** Today arrives with the next workout already worked out (PERF-04); TodayClient is the page itself. */
export default async function TodayPage() {
  const userId = await sessionUserId()
  return (
    <Prefetched queries={userId ? [{ queryKey: ['today'], load: () => todayFor(userId) }] : []}>
      <TodayClient />
    </Prefetched>
  )
}
