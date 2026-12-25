import { NextRequest } from 'next/server'
import { db } from '@/db'
import { chatMessages, chatConversations, users } from '@/db/schema'
import { eq, and, desc } from 'drizzle-orm'
import { logger } from '@/lib/logger'
import { generateStreamingChatResponse, getOpenAIModel, isOpenAIConfigured } from '@/lib/ai'
import { chatRateLimiter } from '@/lib/rate-limit'
import { verifySession } from '@/lib/auth-helpers'
import { logAIUsage, releaseQuota, reserveQuota } from '@/lib/ai-quota'
import { MAX_CHAT_MESSAGE_LENGTH } from '@/lib/chat-limits'
import { getPremiumStatus } from '@/lib/entitlements'
import { withApiTelemetry } from '@/lib/api-telemetry'

async function streamChat(request: NextRequest) {
  try {
    // Rate limiting for chat messages
    const rateLimitResult = await chatRateLimiter(request)
    if (!rateLimitResult.allowed) {
      return new Response(
        JSON.stringify({ error: 'Too many messages. Please slow down.' }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': String(rateLimitResult.retryAfter),
          },
        }
      )
    }

    // Verify session
    const userId = await verifySession(request)
    if (!userId) {
      return new Response('Unauthorized', { status: 401 })
    }

    const premium = await getPremiumStatus(userId)

    const body = await request.json()
    const { conversationId, content } = body

    if (!conversationId || typeof content !== 'string' || !content.trim()) {
      return jsonError('conversationId and content are required', 400)
    }
    if (content.length > MAX_CHAT_MESSAGE_LENGTH) {
      return jsonError(`Messages can be up to ${MAX_CHAT_MESSAGE_LENGTH} characters.`, 400)
    }

    // Verify conversation belongs to user
    const [conversation] = await db
      .select()
      .from(chatConversations)
      .where(
        and(
          eq(chatConversations.id, conversationId),
          eq(chatConversations.userId, userId)
        )
      )
      .limit(1)

    if (!conversation) {
      return new Response('Conversation not found', { status: 404 })
    }

    if (!isOpenAIConfigured()) {
      return jsonError('The coach is not available right now. Please try again later.', 503)
    }

    // Get user profile for context
    const [user] = await db
      .select({
        name: users.name,
        experienceLevel: users.experienceLevel,
        goals: users.goals,
        medicalConditions: users.medicalConditions,
        age: users.age,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!user) {
      return new Response('User not found', { status: 404 })
    }

    const userIsPremium = premium.isPremium

    // Take one credit before calling the model, atomically. It is refunded if the reply fails.
    const reservation = await reserveQuota(userId, 'chat', userIsPremium)
    if (!reservation.allowed) {
      const quota = reservation.quota
      return new Response(
        JSON.stringify({
          error: 'AI chat quota exceeded',
          quota: { used: quota.used, limit: quota.limit, resetAt: quota.resetAt },
          message: userIsPremium
            ? `You've used all ${quota.limit} AI chat messages this month. Resets on ${new Date(quota.resetAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`
            : 'Upgrade to Premium to access AI chat.',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    }

    const startTime = Date.now()

    // Get conversation history
    const previousMessages = await db
      .select({
        role: chatMessages.role,
        content: chatMessages.content,
      })
      .from(chatMessages)
      .where(eq(chatMessages.conversationId, conversationId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(10)

    const conversationHistory = previousMessages.reverse()

    // Build message history for AI
    const messages = [
      ...conversationHistory.map(msg => ({
        role: msg.role as 'user' | 'assistant',
        content: msg.content,
      })),
      { role: 'user' as const, content },
    ]

    let stream: ReadableStream
    try {
      stream = await generateStreamingChatResponse(messages, {
        name: user?.name || undefined,
        experienceLevel: user?.experienceLevel || undefined,
        goals: user?.goals || undefined,
        medicalConditions: user?.medicalConditions || undefined,
        age: user?.age || undefined,
      }, {
        // The question and answer are saved together once the answer is complete.
        onComplete: async (assistantContent: string) => {
          await db.insert(chatMessages).values([
            { conversationId, userId, role: 'user', content },
            { conversationId, userId, role: 'assistant', content: assistantContent },
          ])
          await db
            .update(chatConversations)
            .set({ updatedAt: new Date() })
            .where(eq(chatConversations.id, conversationId))
          await logAIUsage({
            userId,
            feature: 'chat',
            model: getOpenAIModel(),
            responseTime: Date.now() - startTime,
            success: true,
          })
        },
        // A failed or empty reply is free and is not saved (AI-06). The screen gets an error event.
        onError: async (reason) => {
          await releaseQuota(userId, 'chat')
          await logAIUsage({
            userId,
            feature: 'chat',
            model: getOpenAIModel(),
            responseTime: Date.now() - startTime,
            success: false,
            errorMessage: reason,
          })
        },
      })
    } catch (error) {
      // The provider refused before streaming started.
      await releaseQuota(userId, 'chat').catch(() => {})
      await logAIUsage({
        userId,
        feature: 'chat',
        model: getOpenAIModel(),
        responseTime: Date.now() - startTime,
        success: false,
        errorMessage: (error as Error).message,
      }).catch(() => {})
      logger.error('Chat stream could not start', error as Error)
      return jsonError('The coach could not answer just now. Please try again.', 503)
    }

    logger.info('Streaming response started', { conversationId, userId })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  } catch (error) {
    logger.error('Streaming error', error as Error)
    return jsonError('Failed to generate response', 500)
  }
}

function jsonError(error: string, status: number) {
  return new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json' } })
}

export const POST = withApiTelemetry(streamChat, { name: 'chat.stream' })
