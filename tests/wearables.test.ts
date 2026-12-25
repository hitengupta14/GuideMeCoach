import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { eq } from 'drizzle-orm'
import { createUser, request } from './helpers'
import { client, db } from '@/db'
import { wearableConnections, wearableData } from '@/db/schema-mobile'
import { encryptSecret } from '@/lib/secret-crypto'
import { POST as connect } from '@/app/api/v1/wearables/connect/route'
import { GET as connections } from '@/app/api/v1/wearables/connections/route'
import { GET as data } from '@/app/api/v1/wearables/data/route'
import { POST as sync } from '@/app/api/v1/wearables/sync/route'
import { POST as disconnect } from '@/app/api/v1/wearables/disconnect/route'

// Wearables are hidden (MOB-02): off unless ENABLE_WEARABLES is exactly "true".
const noContext = undefined as any
const saved = process.env.ENABLE_WEARABLES

after(async () => {
  if (saved === undefined) delete process.env.ENABLE_WEARABLES
  else process.env.ENABLE_WEARABLES = saved
  await client.end()
})

test('every wearables route but disconnect says the feature is unavailable', async () => {
  const user = await createUser()
  for (const value of [undefined, 'false', '1', 'TRUE']) {
    if (value === undefined) delete process.env.ENABLE_WEARABLES
    else process.env.ENABLE_WEARABLES = value
    const answers = [
      await connect(await request('/api/v1/wearables/connect', { userId: user.id, body: { provider: 'fitbit' } })),
      await connections(await request('/api/v1/wearables/connections', { userId: user.id }), noContext),
      await data(await request('/api/v1/wearables/data?days=7', { userId: user.id })),
      await sync(await request('/api/v1/wearables/sync', { userId: user.id, body: {} }), noContext),
    ]
    for (const res of answers) {
      assert.equal(res.status, 404, `ENABLE_WEARABLES=${value}`)
      assert.equal((await res.json()).code, 'WEARABLES_UNAVAILABLE')
    }
  }
})

test('turned on with "true", the routes answer again', async () => {
  process.env.ENABLE_WEARABLES = 'true'
  const user = await createUser()
  const res = await connections(await request('/api/v1/wearables/connections', { userId: user.id }), noContext)
  assert.equal(res.status, 200)
})

test('while hidden, a person can still disconnect, and stored readings are kept', async () => {
  delete process.env.ENABLE_WEARABLES
  const user = await createUser()
  await db.insert(wearableConnections).values({
    userId: user.id,
    provider: 'apple-health',
    accessToken: encryptSecret('token'),
    isActive: true,
  })
  await db.insert(wearableData).values({ userId: user.id, provider: 'apple-health', metricType: 'steps', value: '4000', recordedAt: new Date() })

  const res = await disconnect(await request('/api/v1/wearables/disconnect', { userId: user.id, body: { provider: 'apple-health' } }), noContext)
  assert.equal(res.status, 200)
  assert.equal((await res.json()).data.disconnected, true)

  const [row] = await db.select().from(wearableConnections).where(eq(wearableConnections.userId, user.id))
  assert.equal(row.isActive, false)
  const readings = await db.select().from(wearableData).where(eq(wearableData.userId, user.id))
  assert.equal(readings.length, 1)
})
