import 'server-only'

import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { userMedicalHistory, users } from '@/db/schema'
import { isPlanRestricted } from './safety'

/** Checks what the user has saved as well as what they sent with this request. */
export async function isUserPlanRestricted(userId: string, requestConditions?: unknown) {
  const [row] = await db
    .select({
      conditions: users.medicalConditions,
      painAreas: users.painAreas,
      history: userMedicalHistory,
    })
    .from(users)
    .leftJoin(userMedicalHistory, eq(userMedicalHistory.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1)

  return isPlanRestricted({
    conditions: [row?.conditions, row?.history?.medicalConditions, requestConditions],
    affectedJoints: row?.history?.affectedJoints,
    painAreas: row?.painAreas,
    exclusions: [
      row?.history?.excludeHighImpactActivities,
      row?.history?.excludeHeavyLifting,
      row?.history?.excludeOverheadMovements,
    ],
  })
}
