'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Download, KeyRound } from 'lucide-react'
import { useSession } from '@/hooks/useSession'
import { apiWrapper } from '@/lib/api-wrapper'
import { getErrorMessage } from '@/lib/error-handler'
import { csrfFetch } from '@/lib/csrf-client'
import { useTheme, type ThemePreference } from '@/components/ThemeProvider'
import {
  Button,
  Dialog,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Switch,
  TextInput,
  buttonClasses,
  useConfirm,
} from '@/components/ui'

type NotificationPrefs = {
  pushEnabled: boolean
  dailyWorkoutReminder: boolean
  missedWorkoutNudges: boolean
  streakReinforcement: boolean
  renewalReminders: boolean
  marketingEmails: boolean
  /** Local hour (0-23) for the daily reminder, in the person's own time zone. */
  reminderHour: number
}

/** 18 → "6:00 pm". Fixed format, so the server and browser render the same text. */
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`

const NOTIFICATION_ROWS: Array<{ key: Exclude<keyof NotificationPrefs, 'reminderHour'>; label: string; description: string }> = [
  { key: 'pushEnabled', label: 'Phone notifications', description: 'Allow the GuideMeCoach app to send notifications to your phone.' },
  { key: 'dailyWorkoutReminder', label: 'Workout reminder', description: 'A reminder on days your plan has a session.' },
  { key: 'missedWorkoutNudges', label: 'Missed workout', description: 'A note when a planned session was not logged.' },
  { key: 'streakReinforcement', label: 'Streaks', description: 'A message when you keep a training streak going.' },
  { key: 'renewalReminders', label: 'Premium ending', description: 'A reminder a few days before your Premium ends.' },
  { key: 'marketingEmails', label: 'News emails', description: 'Occasional emails about new features and offers. Account and payment emails still arrive.' },
]

/** The same rule the server checks (passwordRule in lib/validations.ts), so errors appear before sending. */
function newPasswordProblem(password: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.'
  if (password.length > 200) return 'Use at most 200 characters.'
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Include an upper-case letter, a lower-case letter and a number.'
  }
  return null
}

export default function SettingsPage() {
  const { isLoading, user } = useSession({ required: true })

  if (isLoading || !user) {
    return (
      <div className="mx-auto max-w-reading space-y-6 px-4 py-10" aria-busy="true">
        <span className="sr-only">Loading settings</span>
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-reading space-y-6 px-4 py-10">
      <PageHeader title="Settings" description="Appearance, notifications and your account." />
      <AppearancePanel />
      <NotificationsPanel />
      <AccountPanel />
      <DeletePanel />
    </div>
  )
}

function AppearancePanel() {
  const { preference, setPreference } = useTheme()
  return (
    <Panel title="Appearance">
      <Field label="Theme" hint="Changes straight away on this device.">
        <Select value={preference} onChange={(event) => setPreference(event.target.value as ThemePreference)}>
          <option value="system">Match my device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
      </Field>
    </Panel>
  )
}

function NotificationsPanel() {
  const queryClient = useQueryClient()
  const prefsQuery = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: async () => {
      const { data, error } = await apiWrapper.get<{ preferences: Partial<NotificationPrefs> }>('/api/notifications/preferences')
      if (error) throw new Error(getErrorMessage(error))
      const p = data?.preferences ?? {}
      return {
        ...Object.fromEntries(NOTIFICATION_ROWS.map(({ key }) => [key, Boolean(p[key])])),
        reminderHour: typeof p.reminderHour === 'number' ? p.reminderHour : 18,
      } as NotificationPrefs
    },
  })
  // Edits stay local until saved; null means "no edits yet, show what the server has".
  const [draft, setDraft] = useState<NotificationPrefs | null>(null)
  const prefs = draft ?? prefsQuery.data

  const save = useMutation({
    mutationFn: async (next: NotificationPrefs) => {
      const { error } = await apiWrapper.post('/api/notifications/preferences', next)
      if (error) throw new Error(getErrorMessage(error))
      return next
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['notification-preferences'], saved)
      setDraft(null)
      toast.success('Notification settings saved')
    },
  })

  return (
    <Panel title="Notifications" description="Sent by the GuideMeCoach phone app.">
      {prefsQuery.isPending ? (
        <div className="space-y-3" aria-busy="true">
          <span className="sr-only">Loading notification settings</span>
          {NOTIFICATION_ROWS.map((row) => (
            <Skeleton key={row.key} className="h-12 w-full" />
          ))}
        </div>
      ) : prefsQuery.isError || !prefs ? (
        <ErrorState title="Notification settings did not load" onRetry={() => prefsQuery.refetch()} retrying={prefsQuery.isFetching}>
          Your current settings are unchanged.
        </ErrorState>
      ) : (
        <>
          <div className="divide-y divide-line">
            {NOTIFICATION_ROWS.map((row) => (
              <Switch
                key={row.key}
                label={row.label}
                description={row.description}
                checked={prefs[row.key]}
                // Other reminders do nothing while phone notifications are off.
                disabled={row.key !== 'pushEnabled' && !prefs.pushEnabled}
                onChange={(checked) => setDraft({ ...prefs, [row.key]: checked })}
              />
            ))}
          </div>
          <div className="mt-4">
            <Field label="Reminder time" hint="In your own time zone. At most one reminder a day.">
              <Select
                value={prefs.reminderHour}
                disabled={!prefs.pushEnabled || !prefs.dailyWorkoutReminder}
                onChange={(event) => setDraft({ ...prefs, reminderHour: Number(event.target.value) })}
              >
                {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {save.isError && (
            <Notice tone="danger" live className="mt-4" title="Notification settings were not saved">
              {save.error.message}
            </Notice>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={() => save.mutate(prefs)} loading={save.isPending} disabled={!draft}>
              Save notification settings
            </Button>
            {draft && (
              <Button variant="quiet" onClick={() => setDraft(null)} disabled={save.isPending}>
                Discard changes
              </Button>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}

function AccountPanel() {
  const [passwordOpen, setPasswordOpen] = useState(false)
  return (
    <Panel title="Account">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" onClick={() => setPasswordOpen(true)} icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}>
          Change password
        </Button>
        {/* A file download, so a plain link rather than client navigation. */}
        <a href="/api/export/user-data" className={buttonClasses({ variant: 'secondary' })}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Download my data
        </a>
      </div>
      <p className="mt-3 text-sm text-muted">The download is a JSON file with your profile, health answers, plans, workouts, chats and payments.</p>
      <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </Panel>
  )
}

type PasswordErrors = Partial<Record<'currentPassword' | 'newPassword' | 'confirmPassword' | 'form', string>>

function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [errors, setErrors] = useState<PasswordErrors>({})
  const [saving, setSaving] = useState(false)
  const currentRef = useRef<HTMLInputElement>(null)
  const newRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)

  const close = () => {
    setValues({ currentPassword: '', newPassword: '', confirmPassword: '' })
    setErrors({})
    onClose()
  }

  const validate = (v = values): PasswordErrors => {
    const next: PasswordErrors = {}
    if (!v.currentPassword) next.currentPassword = 'Enter your current password.'
    const problem = newPasswordProblem(v.newPassword)
    if (problem) next.newPassword = problem
    if (v.confirmPassword !== v.newPassword) next.confirmPassword = 'This does not match the new password.'
    return next
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    // Move focus to the first field with a problem, keeping everything typed.
    const first = [
      [found.currentPassword, currentRef],
      [found.newPassword, newRef],
      [found.confirmPassword, confirmRef],
    ].find(([problem]) => problem)
    if (first) {
      ;(first[1] as typeof currentRef).current?.focus()
      return
    }
    setSaving(true)
    const { error } = await apiWrapper.post('/api/auth/change-password', {
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    })
    setSaving(false)
    if (error) {
      setErrors({ form: getErrorMessage(error) })
      return
    }
    toast.success('Password changed. Other devices are signed out.')
    close()
  }

  // Check a field again when the person leaves it, once it has an error showing.
  const recheck = (key: keyof typeof values) => () => {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: validate()[key] }))
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Change password"
      description="You stay signed in here. Other devices will need to sign in again."
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {errors.form && (
          <Notice tone="danger" live>
            {errors.form}
          </Notice>
        )}
        <Field label="Current password" error={errors.currentPassword} required>
          <TextInput
            ref={currentRef}
            type="password"
            autoComplete="current-password"
            value={values.currentPassword}
            onChange={(e) => setValues({ ...values, currentPassword: e.target.value })}
            onBlur={recheck('currentPassword')}
          />
        </Field>
        <Field
          label="New password"
          hint="At least 8 characters, with an upper-case letter, a lower-case letter and a number."
          error={errors.newPassword}
          required
        >
          <TextInput
            ref={newRef}
            type="password"
            autoComplete="new-password"
            value={values.newPassword}
            onChange={(e) => setValues({ ...values, newPassword: e.target.value })}
            onBlur={recheck('newPassword')}
          />
        </Field>
        <Field label="Confirm new password" error={errors.confirmPassword} required>
          <TextInput
            ref={confirmRef}
            type="password"
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={(e) => setValues({ ...values, confirmPassword: e.target.value })}
            onBlur={recheck('confirmPassword')}
          />
        </Field>
        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Change password
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function DeletePanel() {
  const confirm = useConfirm()
  const [deleting, setDeleting] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const deleteAccount = async () => {
    const ok = await confirm({
      title: 'Delete your account?',
      body: 'Your profile, health answers, plans and workout history are removed and cannot be recovered. Payment records are kept for accounting, without your name or email.',
      confirmLabel: 'Delete account',
      danger: true,
    })
    if (!ok) return
    setFailure(null)
    setDeleting(true)
    try {
      const res = await csrfFetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setFailure(data?.error || 'Your account was not deleted. Try again, or contact support.')
        setDeleting(false)
        return
      }
      localStorage.removeItem('appSettings')
      // A full page load on purpose: it drops every piece of the deleted account's state in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/'
    } catch {
      setFailure('Your account was not deleted because the connection failed. Try again.')
      setDeleting(false)
    }
  }

  return (
    <Panel title="Delete account" tone="danger" description="This removes your account and its data for good.">
      {failure && (
        <Notice tone="danger" live className="mb-4">
          {failure}
        </Notice>
      )}
      <Button variant="danger" onClick={deleteAccount} loading={deleting}>
        Delete account
      </Button>
    </Panel>
  )
}
