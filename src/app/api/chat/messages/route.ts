import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { chatMessages, chatConversations } from '@/db/schema'
import { eq, and, desc } from 'drizzle-orm'
import { logger } from '@/lib/logger'
import { chatRateLimiter } from '@/lib/rate-limit'
import { generateChatResponse, getOpenAIModel, isOpenAIConfigured } from '@/lib/ai'
import { MAX_CHAT_MESSAGE_LENGTH } from '@/lib/chat-limits'
import { logAIUsage, releaseQuota, reserveQuota } from '@/lib/ai-quota'
import { verifySession } from '@/lib/auth-helpers'
import { hashAIRequest, getCachedAIResponse, cacheAIResponse } from '@/lib/ai-cache'
import { getPremiumStatus } from '@/lib/entitlements'
import { MAX_PAGE_SIZE, afterCursor, decodeCursor, encodeCursor, pageOf, pageSize } from '@/lib/pagination'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { checkRedFlags } from '@/lib/coach/red-flags'
import { buildCoachContext } from '@/lib/coach/context'
import { COACH_PROMPT_VERSION } from '@/lib/coach/prompt'
import { logSafetyReply, saveExchange } from '@/lib/coach/chat'
import { resetDateLabel } from '@/lib/ai-quota-limits'

// Get messages in a conversation
async function getMessages(request: NextRequest) {
  try {
    // Verify session
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const searchParams = request.nextUrl.searchParams
    const conversationId = searchParams.get('conversationId')

    if (!conversationId || conversationId === 'null') {
      return NextResponse.json({ error: 'Valid conversationId is required' }, { status: 400 })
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
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
    }

    // The latest messages, at most 50 a page, returned oldest first for display (PERF-02).
    // ?cursor= (from nextCursor) goes further back. Without ?paged=1 the reply is the plain array
    // older clients expect; with it, { items, hasMore, nextCursor }.
    const size = pageSize(searchParams, MAX_PAGE_SIZE)
    const cursor = decodeCursor(searchParams.get('cursor'))
    if (cursor === null) return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 })

    const newestFirst = await db
      .select()
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.conversationId, conversationId),
          cursor ? afterCursor(chatMessages.createdAt, chatMessages.id, cursor) : undefined
        )
      )
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(size + 1)

    const page = pageOf(newestFirst, size, (row) => encodeCursor(row.createdAt, row.id))
    const items = page.items.slice().reverse()
    if (searchParams.get('paged') !== '1') return NextResponse.json(items)
    return NextResponse.json({ ...page, items })
  } catch (error) {
    logger.error('Error fetching messages', error as Error)
    return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 })
  }
}


// Add a message to a conversation
async function addMessage(request: NextRequest) {
  try {
    // Rate limiting
    const rateLimitResult = await chatRateLimiter(request)
    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { 
          status: 429,
          headers: { 'Retry-After': rateLimitResult.retryAfter?.toString() || '60' }
        }
      )
    }

    // Verify session
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const premium = await getPremiumStatus(userId)

    const body = await request.json()
    const { conversationId, content } = body

    if (!conversationId || !content || typeof content !== 'string' || !content.trim()) {
      return NextResponse.json(
        { error: 'conversationId and content are required' },
        { status: 400 }
      )
    }
    if (content.length > MAX_CHAT_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `Messages can be up to ${MAX_CHAT_MESSAGE_LENGTH} characters.` },
        { status: 400 }
      )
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
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
    }

    // Warning signs get a fixed answer that points to care, before and instead of the model.
    // It is free, works without a subscription or AI, and is saved like any answer (AI-11).
    const flag = checkRedFlags(content)
    if (flag) {
      const saved = await saveExchange(conversationId, userId, content, flag.reply)
      logSafetyReply(userId, flag, 'chat.messages')
      return NextResponse.json({ ...saved, safety: flag.level }, { status: 201 })
    }

    if (!isOpenAIConfigured()) {
      return NextResponse.json(
        { error: 'The coach is not available right now. Please try again later.', retryable: true },
        { status: 503 }
      )
    }

    // Take one credit before calling the model, atomically; it is refunded if the call fails.
    const reservation = await reserveQuota(userId, 'chat', premium.isPremium)
    if (!reservation.allowed) {
      const quota = reservation.quota
      return NextResponse.json(
        {
          error: 'AI chat quota exceeded',
          quota: { used: quota.used, limit: quota.limit, resetAt: quota.resetAt },
          message: premium.isPremium
            ? `You've used all ${quota.limit} AI chat messages this month. Resets on ${resetDateLabel(quota.resetAt)}`
            : 'Upgrade to Premium to access AI chat. See /pricing for details.',
        },
        { status: 403 }
      )
    }

    // Get conversation history (last 10 messages for context)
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

    const startTime = Date.now()
    // The person's own record (plan, recent workouts, health limits), as data for the coach.
    const coachContext = await buildCoachContext(userId)
    const cacheKey = hashAIRequest('chat', {
      prompt: COACH_PROMPT_VERSION,
      // A changed record (a new workout, a pain entry) must not get yesterday's answer.
      coachContext,
      userId,
      conversationId,
      userMessage: content,
      // Cache should be conversation-aware to avoid stale/wrong replies.
      contextWindow: conversationHistory
        .slice(-4)
        .map((m) => `${m.role}:${m.content}`)
        .join('\n')
        .slice(0, 2000),
    })

    let aiResponseText = (await getCachedAIResponse(cacheKey, 24)) as string | null
    if (!aiResponseText) {
      const result = await generateChatResponse(
        [
          ...conversationHistory.map((msg) => ({ role: msg.role as 'user' | 'assistant', content: msg.content })),
          { role: 'user' as const, content },
        ],
        coachContext
      )

      if (!result.ok) {
        // A failure is free, is not cached, and is not saved as the coach's answer (AI-06).
        await releaseQuota(userId, 'chat')
        await logAIUsage({
          userId,
          feature: 'chat',
          model: getOpenAIModel(),
          responseTime: Date.now() - startTime,
          success: false,
          errorMessage: result.reason,
        })
        return NextResponse.json(
          { error: 'The coach could not answer just now. Please try again.', retryable: true, reason: result.reason },
          { status: 503 }
        )
      }

      aiResponseText = result.text
      await cacheAIResponse(cacheKey, 'chat', aiResponseText, { prompt: COACH_PROMPT_VERSION })
      await logAIUsage({
        userId,
        feature: 'chat',
        model: result.model,
        tokensUsed: result.tokens,
        responseTime: Date.now() - startTime,
        success: true,
      })
    } else {
      logger.info('Using cached chat response', { userId })
    }

    // Saved only once there is a real answer, so a failed send leaves no orphan question behind.
    const { userMessage, assistantMessage } = await saveExchange(conversationId, userId, content, aiResponseText)

    logger.info('Assistant message generated', { conversationId, prompt: COACH_PROMPT_VERSION })

    return NextResponse.json(
      {
        userMessage,
        assistantMessage,
      },
      { status: 201 }
    )
  } catch (error) {
    logger.error('Error adding message', error as Error)
    return NextResponse.json({ error: 'Failed to add message' }, { status: 500 })
  }
}

export const GET = withApiTelemetry(getMessages, { name: 'chat.messages.get' })
export const POST = withApiTelemetry(addMessage, { name: 'chat.messages.post' })
