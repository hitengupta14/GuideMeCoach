import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { logger } from '@/lib/logger'
import { getOpenAIModel, streamFormConsultation } from '@/lib/ai'
import { chatRateLimiter } from '@/lib/rate-limit'
import { z } from 'zod'
import { logAIUsage, releaseQuota, reserveQuota } from '@/lib/ai-quota'
import { MAX_CHAT_MESSAGE_LENGTH } from '@/lib/chat-limits'
import { getPremiumStatus } from '@/lib/entitlements'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { checkRedFlags } from '@/lib/coach/red-flags'
import { EVENT_STREAM_HEADERS, logSafetyReply, safetyEventStream } from '@/lib/coach/chat'
import { resetDateLabel } from '@/lib/ai-quota-limits'

const consultationSchema = z.object({
  exerciseName: z.string().trim().min(1).max(120),
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_LENGTH) }))
    .min(1)
    .max(20),
})

async function streamConsultation(request: NextRequest) {
  try {
    const rl = await chatRateLimiter(request)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': rl.retryAfter?.toString() || '60' } }
      )
    }

    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const premium = await getPremiumStatus(userId)

    // Only the user's and the coach's own turns, bounded in number and length: a client cannot
    // add "system" instructions or send an unbounded conversation.
    const parsed = consultationSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Exercise name and messages required' },
        { status: 400 }
      )
    }
    const { exerciseName, messages } = parsed.data

    // Warning signs in the latest message get a fixed answer pointing to care, free and without
    // the model (AI-11).
    const latest = [...messages].reverse().find((m) => m.role === 'user')
    const flag = latest ? checkRedFlags(latest.content) : null
    if (flag) {
      logSafetyReply(userId, flag, 'form-consultation')
      return new NextResponse(safetyEventStream(flag), { headers: EVENT_STREAM_HEADERS })
    }

    // Get user profile
    const [user] = await db
      .select({
        experienceLevel: users.experienceLevel,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const userIsPremium = premium.isPremium

    const reservation = await reserveQuota(userId, 'chat', userIsPremium)
    if (!reservation.allowed) {
      const quota = reservation.quota
      return NextResponse.json(
        {
          error: 'AI chat quota exceeded',
          quota: { used: quota.used, limit: quota.limit, resetAt: quota.resetAt },
          message: userIsPremium
            ? `You've used all ${quota.limit} AI chat messages this month. Resets on ${resetDateLabel(quota.resetAt)}`
            : 'Upgrade to Premium to access AI coaching.',
        },
        { status: 403 }
      )
    }

    const startTime = Date.now()
    const log = (success: boolean, errorMessage?: string) =>
      logAIUsage({ userId, feature: 'chat', model: getOpenAIModel(), responseTime: Date.now() - startTime, success, errorMessage })

    let stream: ReadableStream
    try {
      stream = await streamFormConsultation(messages, {
        exerciseName,
        userExperienceLevel: user.experienceLevel || 'intermediate',
      }, {
        onComplete: () => log(true),
        // A failed or empty reply is free (AI-06).
        onError: async (reason) => {
          await releaseQuota(userId, 'chat')
          await log(false, reason)
        },
      })
    } catch (error) {
      await releaseQuota(userId, 'chat').catch(() => {})
      await log(false, (error as Error).message).catch(() => {})
      logger.error('Form consultation could not start', error as Error)
      return NextResponse.json({ error: 'The coach could not answer just now. Please try again.', retryable: true }, { status: 503 })
    }

    logger.info('Form consultation stream started', { userId, exerciseName })

    return new NextResponse(stream, { headers: EVENT_STREAM_HEADERS })
  } catch (error) {
    logger.error('Form consultation stream error', error as Error)
    return NextResponse.json({ error: 'Failed to start consultation' }, { status: 500 })
  }
}

export const POST = withApiTelemetry(streamConsultation, { name: 'exercises.form-consultation.stream' })
