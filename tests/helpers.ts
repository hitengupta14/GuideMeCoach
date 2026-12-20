import './env'
import { createHmac, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import { NextRequest } from 'next/server'
import { db } from '@/db'
import { exercises, users, workoutSessions } from '@/db/schema'
import { getJwtSecretKey } from '@/lib/jwt'

export async function createUser(values: Partial<typeof users.$inferInsert> = {}) {
  const [user] = await db
    .insert(users)
    .values({ email: `${randomUUID()}@example.test`, name: 'Test Person', ...values })
    .returning()
  return user
}

export async function createWorkout(userId: string) {
  const id = randomUUID()
  const [exercise] = await db
    .insert(exercises)
    .values({
      name: `Exercise ${id}`,
      slug: id,
      category: 'strength',
      difficulty: 'beginner',
      equipment: ['none'],
      location: 'both',
      description: 'Test',
      stepByStep: [],
    })
    .returning()
  const [session] = await db.insert(workoutSessions).values({ userId, dayName: 'Day 1', duration: 0, completedAt: new Date() }).returning()
  return { exercise, session }
}

export async function request(
  path: string,
  options: { userId?: string; body?: unknown; method?: string; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...options.headers }
  if (options.userId) {
    const token = await new SignJWT({ userId: options.userId })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(getJwtSecretKey())
    headers.authorization = `Bearer ${token}`
  }
  return new NextRequest(`http://localhost${path}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

export function webhookRequest(event: unknown, eventId: string = randomUUID()) {
  const body = JSON.stringify(event)
  const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(body).digest('hex')
  return new NextRequest('http://localhost/api/webhooks/razorpay', {
    method: 'POST',
    headers: { 'x-razorpay-signature': signature, 'x-razorpay-event-id': eventId },
    body,
  })
}

export const noContext = undefined as any
