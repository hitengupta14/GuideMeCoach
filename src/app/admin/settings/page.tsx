'use client'

import { useEffect, useState } from 'react'
import { Button, ErrorState, Field, Notice, PageHeader, Panel, Skeleton, Switch, TextInput, useConfirm } from '@/components/ui'
import { csrfFetch } from '@/lib/csrf-client'

type Settings = {
  maintenanceMode: boolean
  maxUploadSize: number
  enableRegistration: boolean
  enableSocialAuth: boolean
}

/**
 * App-wide settings. Each one here changes what the app does (ADM-02): maintenance mode is
 * enforced by the proxy, registration and Google sign-in by the auth routes, and the upload
 * size by the video upload route. Rate limits are set per route in code, not here.
 */
export default function SettingsPage() {
  const confirm = useConfirm()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  const load = async () => {
    setLoadError(null)
    try {
      const res = await fetch('/api/admin/settings', { credentials: 'include' })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not load settings')
      setSettings(data.settings as Settings)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load settings')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings((prev) => (prev ? { ...prev, [key]: value } : prev))

  const save = async () => {
    if (!settings) return
    if (settings.maintenanceMode) {
      const ok = await confirm({
        title: 'Turn on maintenance mode?',
        body: 'Within 30 seconds everyone except admins sees a maintenance page, and the apps cannot save anything. Sign-in, payments and scheduled jobs keep working.',
        confirmLabel: 'Save and turn on',
        danger: true,
      })
      if (!ok) return
    }
    setSaving(true)
    setResult(null)
    try {
      const res = await csrfFetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not save settings')
      setSettings(data.settings as Settings)
      setResult({ tone: 'success', text: 'Settings saved. Changes reach every server within 30 seconds.' })
    } catch (e) {
      setResult({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save settings' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader title="Settings" description="Settings that apply to everyone using GuideMeCoach." />

      {result && (
        <Notice tone={result.tone} live>
          {result.text}
        </Notice>
      )}

      {loadError ? (
        <ErrorState title="Could not load settings" onRetry={load}>
          {loadError}
        </ErrorState>
      ) : !settings ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          {settings.maintenanceMode && <Notice tone="caution">Maintenance mode is on. Only admins can use the app.</Notice>}
          <Panel title="Access">
            <div className="divide-y divide-line">
              <Switch
                label="Maintenance mode"
                description="Everyone except admins sees a maintenance page, and the apps cannot save anything."
                checked={settings.maintenanceMode}
                onChange={(on) => set('maintenanceMode', on)}
              />
              <Switch
                label="New accounts"
                description="Let people create an account."
                checked={settings.enableRegistration}
                onChange={(on) => set('enableRegistration', on)}
              />
              <Switch
                label="Sign in with Google"
                description="Let people sign in and sign up with Google."
                checked={settings.enableSocialAuth}
                onChange={(on) => set('enableSocialAuth', on)}
              />
            </div>
          </Panel>

          <Panel title="Uploads">
            <Field label="Largest exercise video" hint="In megabytes, from 1 to 2048.">
              <TextInput
                type="number"
                inputMode="numeric"
                unit="MB"
                min={1}
                max={2048}
                value={settings.maxUploadSize}
                onChange={(e) => set('maxUploadSize', Math.min(2048, Math.max(1, Number.parseInt(e.target.value, 10) || 1)))}
              />
            </Field>
          </Panel>

          <Button onClick={save} loading={saving} size="lg">
            Save settings
          </Button>
        </>
      )}
    </div>
  )
}
