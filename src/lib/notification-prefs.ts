/** The notification choices Settings shows, shared by the page and the server that renders it. */
export type NotificationPrefs = {
  pushEnabled: boolean
  dailyWorkoutReminder: boolean
  missedWorkoutNudges: boolean
  streakReinforcement: boolean
  renewalReminders: boolean
  marketingEmails: boolean
  /** Local hour (0-23) for the daily reminder, in the person's own time zone. */
  reminderHour: number
}

export const NOTIFICATION_KEYS = [
  'pushEnabled',
  'dailyWorkoutReminder',
  'missedWorkoutNudges',
  'streakReinforcement',
  'renewalReminders',
  'marketingEmails',
] as const satisfies ReadonlyArray<Exclude<keyof NotificationPrefs, 'reminderHour'>>

/** The stored row (or the API's `preferences`) as the choices Settings edits. */
export function toNotificationPrefs(p: Record<string, unknown> | null | undefined): NotificationPrefs {
  const row = p ?? {}
  return {
    ...(Object.fromEntries(NOTIFICATION_KEYS.map((key) => [key, Boolean(row[key])])) as Omit<NotificationPrefs, 'reminderHour'>),
    reminderHour: typeof row.reminderHour === 'number' ? row.reminderHour : 18,
  }
}
