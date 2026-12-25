import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { chatConversations, chatMessages } from '@/db/schema'
import { logger } from '@/lib/logger'
import type { RedFlag } from './red-flags'

/** Saves a question and its answer together, so a failed send never leaves half an exchange. */
export async function saveExchange(conversationId: string, userId: string, question: string, answer: string) {
  const [userMessage, assistantMessage] = await db
    .insert(chatMessages)
    .values([
      { conversationId, userId, role: 'user', content: question },
      { conversationId, userId, role: 'assistant', content: answer },
    ])
    .returning()
  await db.update(chatConversations).set({ updatedAt: new Date() }).where(eq(chatConversations.id, conversationId))
  return { userMessage, assistantMessage }
}

/** Records that a warning sign was answered without the model. The message text is not logged. */
export function logSafetyReply(userId: string, flag: RedFlag, where: string) {
  logger.info('Coach safety reply sent instead of a model answer', { userId, level: flag.level, sign: flag.sign, where })
}

/** The fixed safety reply in the same event-stream form as a streamed model answer. */
export function safetyEventStream(flag: RedFlag): ReadableStream {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: flag.reply, safety: flag.level })}\n\n`))
      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    },
  })
}

export const EVENT_STREAM_HEADERS = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
  Connection: 'keep-alive',
}
