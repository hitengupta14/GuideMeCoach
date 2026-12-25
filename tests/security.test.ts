import { createUser, createWorkout, noContext, request } from './helpers'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { NextRequest, NextResponse } from 'next/server'
import { eq, sql } from 'drizzle-orm'
import { client, db } from '@/db'
import { chatConversations, measurementEntries, painEntries, refreshTokens, userMedicalHistory, users, workoutSessions } from '@/db/schema'
import { payments, videos } from '@/db/schema-mobile'
import { hashPassword, passwordNeedsRehash } from '@/lib/auth'
import { createRefreshToken, rotateRefreshToken } from '@/lib/refresh-token'
import { linkGoogleSignIn } from '@/lib/google-link'
import { cacheAIResponse } from '@/lib/ai-cache'
import { aiResponseCache } from '@/db/schema'
import { proxy } from '@/proxy'
import { GET as adminUser } from '@/app/api/admin/users/[userId]/route'
import { GET as adminUsers } from '@/app/api/admin/users/route'
import { POST as blockUser } from '@/app/api/admin/users/[userId]/block/route'
import { POST as adminDelete } from '@/app/api/admin/users/[userId]/delete/route'
import { PUT as updateOwnProfile } from '@/app/api/users/[userId]/profile/route'
import { POST as changePassword } from '@/app/api/auth/change-password/route'
import { POST as login } from '@/app/api/auth/login/route'
import { POST as signup } from '@/app/api/auth/signup/route'
import { POST as refresh } from '@/app/api/auth/refresh/route'
import { POST as deleteAccount } from '@/app/api/account/delete/route'

after(() => client.end())

const SECRET_KEY = /password|token/i
const PASSWORD = 'Correct-horse-1'

async function personWithPassword(values: Partial<typeof users.$inferInsert> = {}) {
  return createUser({ passwordHash: await hashPassword(PASSWORD), emailVerified: true, ...values })
}

const browser = { origin: 'http://localhost' }

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

const stored = async (token: string) =>
  (await db.select().from(refreshTokens).where(sql`${refreshTokens.token} in (${createHash('sha256').update(token).digest('hex')}, ${token})`))[0]

test('no response gives out password hashes or tokens', async () => {
  const admin = await createUser({ isAdmin: true, adminRole: 'support_admin' })
  const person = await createUser({ passwordHash: 'x', passwordResetToken: 'y', emailVerificationToken: 'z' })

  const detail = await (await adminUser(await request(`/api/admin/users/${person.id}`, { userId: admin.id }), { params: Promise.resolve({ userId: person.id }) })).json()
  assert.ok(detail.user.email)
  assert.deepEqual(Object.keys(detail.user).filter((k) => SECRET_KEY.test(k)), [])

  const list = await (await adminUsers(await request('/api/admin/users', { userId: admin.id }), noContext)).json()
  const keys = new Set<string>(list.data.users.flatMap((u: object) => Object.keys(u)))
  assert.ok(keys.has('email'))
  assert.deepEqual([...keys].filter((k) => SECRET_KEY.test(k)), [])

  const own = await updateOwnProfile(await request(`/api/users/${person.id}/profile`, { userId: person.id, method: 'PUT', body: { name: 'New Name' } }), { params: Promise.resolve({ userId: person.id }) })
  assert.equal(own.status, 200)
  assert.deepEqual(Object.keys(await own.json()).filter((k) => SECRET_KEY.test(k)), [])
})

test('admins can only act on accounts their role allows', async () => {
  const support = await createUser({ isAdmin: true, adminRole: 'support_admin' })
  const superAdmin = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  const member = await createUser()
  const block = async (actor: string, target: string) =>
    (await blockUser(await request(`/api/admin/users/${target}/block`, { userId: actor, body: { reason: 'test' } }), { params: Promise.resolve({ userId: target }) })).status

  assert.equal(await block(support.id, superAdmin.id), 403)
  assert.equal(await block(support.id, support.id), 403)
  assert.equal(await block(superAdmin.id, superAdmin.id), 403)
  assert.equal(await block(support.id, randomUUID()), 404)
  assert.equal(await block(support.id, member.id), 200)
  assert.equal(await block(superAdmin.id, support.id), 200)
  const [after] = await db.select({ status: users.status }).from(users).where(eq(users.id, superAdmin.id))
  assert.equal(after.status, 'active')

  const otherSupport = await createUser({ isAdmin: true, adminRole: 'support_admin' })
  const del = await adminDelete(await request(`/api/admin/users/${superAdmin.id}/delete`, { userId: otherSupport.id, body: { type: 'soft' } }), { params: Promise.resolve({ userId: superAdmin.id }) })
  assert.equal(del.status, 403)
})

test('changing the password signs out every other device', async () => {
  const person = await personWithPassword()
  const otherDevice = await createRefreshToken(person.id)

  const bad = await changePassword(await request('/api/auth/change-password', { userId: person.id, body: { currentPassword: PASSWORD, newPassword: 'short' } }))
  assert.equal(bad.status, 400)

  const res = await changePassword(
    await request('/api/auth/change-password', { userId: person.id, body: { currentPassword: PASSWORD, newPassword: 'Another-pass-2' }, headers: browser })
  )
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.data, undefined, 'a browser gets cookies, not tokens in the body')
  const thisDevice = (res as NextResponse).cookies.get('refresh_token')?.value
  assert.ok(thisDevice)

  assert.equal(await rotateRefreshToken(otherDevice.token), null)
  assert.ok(await rotateRefreshToken(thisDevice!))
})

test('refresh tokens are stored hashed, rotate once, and tolerate a second tab', async () => {
  const person = await createUser()
  const { token } = await createRefreshToken(person.id)
  const row = await stored(token)
  assert.notEqual(row.token, token)
  assert.equal(row.token, createHash('sha256').update(token).digest('hex'))

  // Three tabs refresh at the same moment: all stay signed in, and the token was exchanged once.
  const results = await Promise.all([1, 2, 3].map(() => rotateRefreshToken(token)))
  assert.ok(results.every(Boolean))
  const [original] = await db.select().from(refreshTokens).where(eq(refreshTokens.id, row.id))
  assert.ok(original.revokedAt && original.replacedBy)

  // Used again long after the exchange: treated as stolen, and every session ends.
  await db.update(refreshTokens).set({ revokedAt: new Date(Date.now() - 60_000) }).where(eq(refreshTokens.id, row.id))
  assert.equal(await rotateRefreshToken(token), null)
  const live = await db.select().from(refreshTokens).where(sql`${refreshTokens.userId} = ${person.id} and ${refreshTokens.revokedAt} is null`)
  assert.equal(live.length, 0)
  assert.equal(await rotateRefreshToken(results[0]!.refreshToken), null)
})

test('tokens saved before hashing still work until they expire', async () => {
  const person = await createUser()
  const legacy = randomUUID() + randomUUID()
  await db.insert(refreshTokens).values({ userId: person.id, token: legacy, expiresAt: new Date(Date.now() + 86_400_000) })
  const rotated = await rotateRefreshToken(legacy)
  assert.ok(rotated)
  assert.equal((await stored(rotated.refreshToken)).token, createHash('sha256').update(rotated.refreshToken).digest('hex'))
})

test('browsers never receive tokens in a response body; the mobile app does', async () => {
  const person = await personWithPassword()
  const web = await login(post('/api/auth/login', { email: person.email, password: PASSWORD }, browser))
  assert.equal(web.status, 200)
  const webBody = await web.json()
  assert.equal(webBody.data.token, undefined)
  assert.equal(webBody.data.refreshToken, undefined)
  assert.ok((web as NextResponse).cookies.get('refresh_token')?.value)

  const app = await (await login(post('/api/auth/login', { email: person.email, password: PASSWORD }, { 'x-client': 'mobile' }))).json()
  assert.ok(app.data.token && app.data.refreshToken)
  const older = await (await login(post('/api/auth/login', { email: person.email, password: PASSWORD }))).json()
  assert.ok(older.data.refreshToken, 'older app versions send no Origin header and still get tokens')

  const refreshed = await (await refresh(post('/api/auth/refresh', { refreshToken: app.data.refreshToken }, browser))).json()
  assert.equal(refreshed.data.refreshToken, undefined)
})

test('login does not reveal whether an account exists or its state', async () => {
  const blocked = await personWithPassword({ status: 'blocked' })
  const unverified = await personWithPassword({ emailVerified: false })
  const attempt = async (email: string, password: string) => {
    const res = await login(post('/api/auth/login', { email, password }, browser))
    return [res.status, (await res.json()).error]
  }
  const wrong = await attempt(blocked.email, 'Wrong-pass-1')
  assert.deepEqual(wrong, [401, 'Invalid credentials'])
  assert.deepEqual(await attempt(unverified.email, 'Wrong-pass-1'), wrong)
  assert.deepEqual(await attempt(`${randomUUID()}@example.test`, 'Wrong-pass-1'), wrong)
  assert.equal((await attempt(blocked.email, PASSWORD))[0], 403)
  assert.equal((await attempt(unverified.email, PASSWORD))[0], 403)

  const existing = await personWithPassword()
  const again = await signup(post('/api/auth/signup', { email: existing.email, password: PASSWORD, name: 'Someone' }, browser))
  const fresh = await signup(post('/api/auth/signup', { email: `${randomUUID()}@example.test`, password: PASSWORD, name: 'Someone' }, browser))
  assert.deepEqual([again.status, Object.keys((await again.json()).data.user)], [fresh.status, Object.keys((await fresh.json()).data.user)])
  const [unchanged] = await db.select({ name: users.name }).from(users).where(eq(users.id, existing.id))
  assert.equal(unchanged.name, existing.name)
})

test('too many guesses lock one account, whatever the address', async () => {
  const person = await personWithPassword()
  const statuses: number[] = []
  for (let i = 0; i < 11; i++) {
    const res = await login(post('/api/auth/login', { email: person.email, password: 'Wrong-pass-1' }, { ...browser, 'x-forwarded-for': `10.0.0.${i}` }))
    statuses.push(res.status)
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401), JSON.stringify(statuses))
  assert.equal(statuses[10], 429, JSON.stringify(statuses))
})

test('old password hashes are upgraded at login and keep working', async () => {
  const { pbkdf2Sync, randomBytes } = await import('node:crypto')
  const salt = randomBytes(16).toString('hex')
  const legacy = `${salt}:${pbkdf2Sync(PASSWORD, salt, 100000, 64, 'sha512').toString('hex')}`
  const person = await createUser({ passwordHash: legacy, emailVerified: true })
  assert.equal((await login(post('/api/auth/login', { email: person.email, password: PASSWORD }, browser))).status, 200)
  const [after] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, person.id))
  assert.equal(passwordNeedsRehash(after.hash!), false)
  assert.equal((await login(post('/api/auth/login', { email: person.email, password: PASSWORD }, browser))).status, 200)
})

test('signing in with Google takes over an unverified account safely', async () => {
  const squatter = await personWithPassword({ emailVerified: false })
  const session = await createRefreshToken(squatter.id)
  assert.deepEqual(await linkGoogleSignIn(squatter, { emailVerified: false, name: 'Owner' }), { ok: false, reason: 'google_email_unverified' })

  assert.deepEqual(await linkGoogleSignIn(squatter, { emailVerified: true, name: 'Owner' }), { ok: true })
  const [owner] = await db.select().from(users).where(eq(users.id, squatter.id))
  assert.equal(owner.passwordHash, null)
  assert.equal(owner.emailVerified, true)
  assert.equal(await rotateRefreshToken(session.token), null)
  assert.equal((await login(post('/api/auth/login', { email: squatter.email, password: PASSWORD }, browser))).status, 401)

  // A verified account keeps its password when Google is added.
  const verified = await personWithPassword()
  await linkGoogleSignIn(verified, { emailVerified: true, name: '' })
  const [kept] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, verified.id))
  assert.ok(kept.hash)
})

async function personWithEverything() {
  const person = await personWithPassword({ medicalConditions: ['knee_pain'] })
  const { exercise } = await createWorkout(person.id)
  await db.insert(painEntries).values({ userId: person.id, bodyPart: 'knee', painLevel: 3 } as any)
  await db.insert(measurementEntries).values({ userId: person.id, type: 'weight', value: 70 })
  await db.insert(userMedicalHistory).values({ userId: person.id, conditionType: 'injury', conditionName: 'knee' } as any)
  await db.insert(chatConversations).values({ userId: person.id, topic: 'general', title: 'Hi' } as any)
  await db.insert(videos).values({ userId: person.id, exerciseId: exercise.id, s3Key: 'k', fileName: 'f', fileSize: 1, mimeType: 'video/mp4' } as any)
  await db.insert(payments).values({ userId: person.id, amount: '29900', amountMinor: 29900, status: 'succeeded' })
  await createRefreshToken(person.id)
  return person
}

const remaining = async (userId: string) =>
  (await Promise.all([painEntries, measurementEntries, userMedicalHistory, chatConversations, workoutSessions, videos, refreshTokens].map(
    async (t) => (await db.select().from(t).where(eq((t as any).userId, userId))).length
  ))).reduce((a, b) => a + b, 0)

test('deleting an account removes health data and keeps payment records', async () => {
  const person = await personWithEverything()
  const res = await deleteAccount(await request('/api/account/delete', { userId: person.id, body: { confirm: true } }), noContext)
  assert.equal(res.status, 200)
  assert.equal(await remaining(person.id), 0)
  const [row] = await db.select().from(users).where(eq(users.id, person.id))
  assert.deepEqual([row.status, row.medicalConditions, row.passwordHash, row.email.startsWith('deleted_')], ['deleted', null, null, true])
  assert.equal((await db.select().from(payments).where(eq(payments.userId, person.id))).length, 1)
})

test('an admin can permanently delete someone who has paid', async () => {
  const superAdmin = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  const person = await personWithEverything()
  const [payment] = await db.select().from(payments).where(eq(payments.userId, person.id))
  const res = await adminDelete(await request(`/api/admin/users/${person.id}/delete`, { userId: superAdmin.id, body: { type: 'hard' } }), { params: Promise.resolve({ userId: person.id }) })
  assert.equal(res.status, 200)
  assert.equal((await db.select().from(users).where(eq(users.id, person.id))).length, 0)
  const [kept] = await db.select().from(payments).where(eq(payments.id, payment.id))
  assert.equal(kept.userId, null)
})

test('the AI cache keeps no messages or health details', async () => {
  const key = randomUUID()
  await cacheAIResponse(key, 'planner', { days: [] }, { goal: 'strength', medicalConditions: ['knee_pain'], userMessage: 'my knee hurts' })
  const [row] = await db.select().from(aiResponseCache).where(eq(aiResponseCache.cacheKey, key))
  assert.deepEqual(row.metadata, { goal: 'strength' })
})

test('the phone can delete an account with its Bearer token; a cookie without a CSRF token cannot', async () => {
  const person = await createUser()
  // The phone signs requests with Bearer tokens, which carry no cookies to forge.
  const phone = await proxy(await request('/api/account/delete', { userId: person.id, body: { confirm: true } }))
  assert.notEqual(phone.status, 403)
  assert.equal(phone.headers.get('x-middleware-next'), '1')

  const bearer = (await request('/api/account/delete', { userId: person.id, body: { confirm: true } })).headers.get('authorization')!
  const browser = await proxy(
    new NextRequest('http://localhost/api/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `session=${bearer.slice('Bearer '.length)}` },
      body: JSON.stringify({ confirm: true }),
    })
  )
  assert.equal(browser.status, 403)
})
