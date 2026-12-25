import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { and, eq, inArray } from 'drizzle-orm'
import { client, db } from '@/db'
import { emailCampaignRecipients, emailCampaigns, notificationPreferences } from '@/db/schema'
import { GET as listRoute, POST as createRoute } from '@/app/api/admin/emails/campaigns/route'
import { POST as actionRoute } from '@/app/api/admin/emails/campaigns/[campaignId]/route'
import { POST as unsubscribeRoute } from '@/app/api/email/unsubscribe/route'
import { changeCampaign, oneClickUnsubscribeUrl, sendNextBatch, unsubscribeToken } from '@/lib/email-campaigns'

after(async () => {
  await client.end()
})

type Sent = { to: string; idempotencyKey?: string; headers?: Record<string, string>; text?: string }

/** A stand-in email service that records what it was asked to send. */
function fakeSender(fails: Set<string> = new Set()) {
  const sent: Sent[] = []
  const send = async (options: Sent & { subject: string; html: string }) => {
    sent.push(options)
    return !fails.has(options.to)
  }
  return { sent, send }
}

async function admin() {
  return (await createUser({ isAdmin: true, adminRole: 'super_admin', emailVerified: true })).id
}

async function reader(values: Parameters<typeof createUser>[0] = {}) {
  return createUser({ emailVerified: true, status: 'active', ...values })
}

async function draft(adminId: string) {
  const res = await createRoute(
    await request('/api/admin/emails/campaigns', {
      method: 'POST',
      userId: adminId,
      body: { name: 'Spring update', subject: 'New in GuideMeCoach', content: 'Hello.\n\nThere is more.', audience: { segment: 'all' } },
    })
  )
  assert.equal(res.status, 201)
  const { campaign } = await res.json()
  assert.equal(campaign.status, 'draft')
  return campaign.id as string
}

const rowFor = async (campaignId: string, userId: string) =>
  (await db.select().from(emailCampaignRecipients).where(and(eq(emailCampaignRecipients.campaignId, campaignId), eq(emailCampaignRecipients.userId, userId))))[0]

const action = async (adminId: string, campaignId: string, name: string) =>
  actionRoute(await request(`/api/admin/emails/campaigns/${campaignId}`, { method: 'POST', userId: adminId, body: { action: name } }), {
    params: Promise.resolve({ campaignId }),
  })

test('saving a campaign sends nothing; starting it leaves out people who turned off news emails', async () => {
  const adminId = await admin()
  const keen = await reader()
  const optedOut = await reader()
  const unverified = await createUser({ emailVerified: false })
  await db.insert(notificationPreferences).values({ userId: optedOut.id, marketingEmails: false })

  const campaignId = await draft(adminId)
  assert.equal((await db.select().from(emailCampaignRecipients).where(eq(emailCampaignRecipients.campaignId, campaignId))).length, 0)

  const res = await action(adminId, campaignId, 'start')
  assert.equal(res.status, 200)
  assert.equal((await res.json()).campaign.status, 'sending')
  assert.ok(await rowFor(campaignId, keen.id))
  assert.equal(await rowFor(campaignId, optedOut.id), undefined)
  assert.equal(await rowFor(campaignId, unverified.id), undefined)

  // Starting twice is refused rather than queueing everyone again.
  assert.equal((await action(adminId, campaignId, 'start')).status, 409)
  await changeCampaign(campaignId, 'cancel')
})

test('an interrupted campaign resumes without emailing anyone twice', async () => {
  const adminId = await admin()
  const people = await Promise.all([reader(), reader(), reader(), reader(), reader()])
  const emails = new Set(people.map((p) => p.email))
  const campaignId = await draft(adminId)
  await changeCampaign(campaignId, 'start')
  const { sent, send } = fakeSender()

  // Two batches go out, then the process dies with a third batch claimed but not sent.
  await sendNextBatch(campaignId, { batchSize: 2, gapMs: 0, send })
  await sendNextBatch(campaignId, { batchSize: 2, gapMs: 0, send })
  const ours = await db
    .select()
    .from(emailCampaignRecipients)
    .where(and(eq(emailCampaignRecipients.campaignId, campaignId), inArray(emailCampaignRecipients.userId, people.map((p) => p.id))))
  const pending = ours.filter((r) => r.status === 'pending').slice(0, 1)
  if (pending.length) {
    await db
      .update(emailCampaignRecipients)
      .set({ status: 'sending', claimedAt: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(emailCampaignRecipients.id, pending[0].id))
  }

  // Pausing stops the queue; resuming carries on.
  await changeCampaign(campaignId, 'pause')
  const whilePaused = sent.length
  await sendNextBatch(campaignId, { batchSize: 50, gapMs: 0, send })
  assert.equal(sent.length, whilePaused)

  await changeCampaign(campaignId, 'resume')
  let campaign = await sendNextBatch(campaignId, { batchSize: 500, gapMs: 0, send })
  while (campaign?.status === 'sending') campaign = await sendNextBatch(campaignId, { batchSize: 500, gapMs: 0, send })
  assert.equal(campaign?.status, 'sent')

  const toUs = sent.filter((s) => emails.has(s.to))
  assert.equal(toUs.length, 5)
  assert.equal(new Set(toUs.map((s) => s.to)).size, 5)
  // Every email can be unsubscribed from in one click, and retries cannot repeat it.
  for (const s of toUs) {
    assert.match(s.headers?.['List-Unsubscribe'] ?? '', /\/api\/email\/unsubscribe\?u=.+&t=/)
    assert.equal(s.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
    assert.match(s.idempotencyKey ?? '', /^campaign-/)
    assert.match(s.text ?? '', /Stop news emails: .*\/unsubscribe\?u=/)
  }
  const [saved] = await db.select().from(emailCampaigns).where(eq(emailCampaigns.id, campaignId))
  assert.equal(saved.sentCount + saved.failedCount + saved.skippedCount, saved.recipientCount)
  assert.ok(saved.finishedAt)
})

test('someone who unsubscribes during a campaign is skipped, and failures are not called sent', async () => {
  const adminId = await admin()
  const [stays, leaves, bounces] = await Promise.all([reader(), reader(), reader()])
  const campaignId = await draft(adminId)
  await changeCampaign(campaignId, 'start')

  // Unsubscribes from an earlier email's link after this campaign started.
  const res = await unsubscribeRoute(
    await request(`/api/email/unsubscribe?u=${leaves.id}&t=${unsubscribeToken(leaves.id)}`, { method: 'POST', body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
  )
  assert.equal(res.status, 200)

  const failing = fakeSender(new Set([bounces.email]))
  let campaign = await sendNextBatch(campaignId, { batchSize: 500, gapMs: 0, send: failing.send })
  while (campaign?.status === 'sending') campaign = await sendNextBatch(campaignId, { batchSize: 500, gapMs: 0, send: failing.send })
  assert.equal(campaign?.status, 'partly_sent')
  assert.equal((await rowFor(campaignId, stays.id)).status, 'sent')
  assert.equal((await rowFor(campaignId, leaves.id)).status, 'skipped')
  assert.equal((await rowFor(campaignId, bounces.id)).status, 'failed')
  assert.ok(!failing.sent.some((s) => s.to === leaves.email))

  // Retrying sends only the failed ones.
  await changeCampaign(campaignId, 'retry_failed')
  const working = fakeSender()
  campaign = await sendNextBatch(campaignId, { batchSize: 500, gapMs: 0, send: working.send })
  assert.equal(campaign?.status, 'sent')
  assert.deepEqual(working.sent.map((s) => s.to), [bounces.email])
})

test('cancelling leaves the rest out; unsubscribe links only work for their own person', async () => {
  const adminId = await admin()
  const person = await reader()
  const campaignId = await draft(adminId)
  await changeCampaign(campaignId, 'start')
  assert.equal((await action(adminId, campaignId, 'cancel')).status, 200)
  assert.equal((await rowFor(campaignId, person.id)).status, 'skipped')
  const { sent, send } = fakeSender()
  await sendNextBatch(campaignId, { gapMs: 0, send })
  assert.equal(sent.length, 0)
  assert.equal((await action(adminId, campaignId, 'resume')).status, 409)

  const other = await reader()
  const forged = await unsubscribeRoute(await request(`/api/email/unsubscribe?u=${other.id}&t=${unsubscribeToken(person.id)}`, { method: 'POST' }))
  assert.equal(forged.status, 400)
  const page = await unsubscribeRoute(await request('/api/email/unsubscribe', { method: 'POST', body: { u: other.id, t: unsubscribeToken(other.id) } }))
  assert.equal(page.status, 200)
  const [prefs] = await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, other.id))
  assert.equal(prefs.marketingEmails, false)
  assert.ok(oneClickUnsubscribeUrl(other.id).includes(`u=${other.id}`))
})

test('a test send goes only to the admin; campaigns need the system permission', async () => {
  const adminId = await admin()
  const campaignId = await draft(adminId)
  const res = await action(adminId, campaignId, 'test')
  assert.equal(res.status, 200)
  assert.match((await res.json()).testSentTo, /@example\.test$/)
  assert.equal((await db.select().from(emailCampaignRecipients).where(eq(emailCampaignRecipients.campaignId, campaignId))).length, 0)

  const contentAdmin = (await createUser({ isAdmin: true, adminRole: 'content_admin' })).id
  assert.equal((await listRoute(await request('/api/admin/emails/campaigns', { userId: contentAdmin }))).status, 403)
  const reach = await (await listRoute(await request('/api/admin/emails/campaigns?segment=all', { userId: adminId }))).json()
  assert.equal(typeof reach.reach, 'number')
})
