import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { SignJWT } from 'jose'
import { NextRequest } from 'next/server'
import { eq } from 'drizzle-orm'
import { appSettings } from '@/db/schema'
import { getGlobalAppSettings } from '@/lib/app-settings'
import { client, db } from '@/db'
import { proxy } from '@/proxy'
import { forgetMaintenanceCache } from '@/lib/maintenance'
import { getJwtSecretKey } from '@/lib/jwt'
import { GET as getSettings, PUT as putSettings } from '@/app/api/admin/settings/route'

// Other test files share this database but never go through the proxy, so the switch below
// only affects this file. Only maintenanceMode is changed, and it is put back afterwards.
const setMaintenance = async (on: boolean) => {
  const current = await getGlobalAppSettings({ createIfMissing: true })
  await db.update(appSettings).set({ value: { ...current, maintenanceMode: on } }).where(eq(appSettings.key, 'global'))
  forgetMaintenanceCache()
}

before(() => setMaintenance(true))
after(async () => {
  await setMaintenance(false)
  await client.end()
})

async function page(path: string, userId?: string) {
  const headers: Record<string, string> = {}
  if (userId) {
    const token = await new SignJWT({ userId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(getJwtSecretKey())
    headers.cookie = `session=${token}; profile_complete=1`
  }
  return proxy(new NextRequest(`http://localhost${path}`, { headers }))
}
const rewrittenTo = (res: Response) => res.headers.get('x-middleware-rewrite')

test('with maintenance on, people see the maintenance page and the API answers 503', async () => {
  const person = await createUser()
  const home = await page('/today', person.id)
  assert.match(rewrittenTo(home) ?? '', /\/maintenance$/)
  assert.equal(home.headers.get('retry-after'), '300')
  assert.match(rewrittenTo(await page('/')) ?? '', /\/maintenance$/)

  const api = await proxy(await request('/api/workouts', { userId: person.id }))
  assert.equal(api.status, 503)
  assert.equal((await api.json()).code, 'MAINTENANCE')
})

test('admins, sign-in, webhooks, jobs and unsubscribe links keep working', async () => {
  const admin = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  assert.equal(rewrittenTo(await page('/today', admin.id)), null)
  assert.notEqual((await proxy(await request('/api/workouts', { userId: admin.id }))).status, 503)
  // A blocked admin is not an admin.
  const blocked = await createUser({ isAdmin: true, adminRole: 'super_admin', status: 'blocked' })
  assert.equal((await proxy(await request('/api/workouts', { userId: blocked.id }))).status, 503)

  for (const path of ['/api/webhooks/razorpay', '/api/cron/email-campaigns', '/api/health', '/api/auth/login', '/api/email/unsubscribe']) {
    assert.notEqual((await proxy(await request(path, { method: 'POST', body: {} }))).status, 503, path)
  }
  assert.equal(rewrittenTo(await page('/auth/login')), null)
  assert.equal(rewrittenTo(await page('/maintenance')), null)
})

test('with maintenance off, nothing is blocked; the unused rate-limit setting is gone', async () => {
  await setMaintenance(false)
  const person = await createUser()
  assert.equal(rewrittenTo(await page('/today', person.id)), null)
  assert.notEqual((await proxy(await request('/api/workouts', { userId: person.id }))).status, 503)

  const admin = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  const settings = (await (await getSettings(await request('/api/admin/settings', { userId: admin.id }))).json()).settings
  assert.equal('apiRateLimit' in settings, false)
  assert.equal(typeof settings.maintenanceMode, 'boolean')
  const rejected = await putSettings(await request('/api/admin/settings', { method: 'PUT', userId: admin.id, body: { apiRateLimit: 5 } }))
  assert.equal(rejected.status, 400)
  await setMaintenance(true)
})
