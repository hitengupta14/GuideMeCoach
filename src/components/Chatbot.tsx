'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Markdown } from '@/components/Markdown'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { csrfFetch } from '@/lib/csrf-client'
import { AI_QUOTAS_KEY } from '@/hooks/useAIQuota'
import { MAX_CHAT_MESSAGE_LENGTH } from '@/lib/chat-limits'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  streaming?: boolean
}

interface ConversationSummary {
  id: string
  topic: string | null
  title: string | null
  updatedAt: string | null
}

const TOPIC_NAMES: Record<string, string> = {
  exercise_form: 'Exercise form',
  alternative_exercises: 'Alternative exercises',
  safety: 'Safety and injuries',
  general: 'General questions',
}

interface ChatbotProps {
  conversationId?: string
}

export default function Chatbot({ conversationId: initialConversationId }: ChatbotProps) {
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId || null)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [topic, setTopic] = useState<string | null>(null)
  // A conversation made by a first message whose answer failed, reused when it is sent again.
  const createdId = useRef<string | null>(null)
  const [streamingMessage, setStreamingMessage] = useState<string>('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const messagesRef = useRef<HTMLDivElement>(null)
  // Messages load 50 at a time; earlier ones are added above on request (PERF-02).
  const [earlierCursor, setEarlierCursor] = useState<string | null>(null)
  const [loadingEarlier, setLoadingEarlier] = useState(false)

  // Keep the newest message in view (not when earlier ones are added above).
  const lastMessageId = messages[messages.length - 1]?.id
  useEffect(() => {
    // Scroll the message list itself: scrollIntoView would also move the page under the header.
    const list = messagesRef.current
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [lastMessageId, streamingMessage])

  // Earlier conversations, newest first, so leaving the page never loses one.
  const recent = useQuery({
    queryKey: ['chat-conversations'],
    enabled: !conversationId,
    queryFn: async () => {
      const res = await fetch('/api/chat/conversations', { credentials: 'include' })
      if (!res.ok) throw new Error('Conversations unavailable')
      const list = (await res.json()) as ConversationSummary[]
      return Array.isArray(list) ? list.slice(0, 5) : []
    },
  })

  const fetchMessages = useCallback(async (conversationIdOverride?: string) => {
    const cid = conversationIdOverride ?? conversationId
    if (!cid || cid === 'null') return
    
    try {
      const response = await fetch(`/api/chat/messages?paged=1&conversationId=${encodeURIComponent(cid)}`)
      if (!response.ok) {
        console.error('Error fetching messages:', response.statusText)
        return
      }
      const data = await response.json()
      setMessages(data.items ?? [])
      setEarlierCursor(data.hasMore ? data.nextCursor : null)
    } catch (error) {
      console.error('Error fetching messages:', error)
    }
  }, [conversationId])

  const loadEarlier = async () => {
    if (!conversationId || !earlierCursor) return
    setLoadingEarlier(true)
    try {
      const response = await fetch(`/api/chat/messages?paged=1&conversationId=${encodeURIComponent(conversationId)}&cursor=${encodeURIComponent(earlierCursor)}`)
      if (!response.ok) return
      const data = await response.json()
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id))
        return [...(data.items ?? []).filter((m: Message) => !seen.has(m.id)), ...prev]
      })
      setEarlierCursor(data.hasMore ? data.nextCursor : null)
    } finally {
      setLoadingEarlier(false)
    }
  }

  // Fetch messages if conversation exists
  useEffect(() => {
    if (conversationId && conversationId !== 'null') {
      fetchMessages()
    }
  }, [conversationId, fetchMessages])

  // Picking a topic only opens the chat. The conversation is created with the first message, so
  // a topic opened and left leaves no empty conversation behind.
  const startConversation = (selectedTopic: string) => {
    setTopic(selectedTopic)
    createdId.current = null
    setMessages([])
    setEarlierCursor(null)
    setSendError(null)
  }

  const createConversation = async (selectedTopic: string): Promise<string> => {
    const response = await csrfFetch('/api/chat/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: selectedTopic, title: `${selectedTopic} Discussion` }),
    })
    const data = response.ok ? await response.json().catch(() => null) : null
    if (!data?.id) throw new Error('The chat could not be started just now. Please try again.')
    return data.id
  }

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || (!conversationId && !topic) || loading || isStreaming) return

    const userMessage = input
    setInput('')
    setLoading(true)

    // Add user message immediately
    const tempUserMessage: Message = {
      id: 'temp-' + Date.now(),
      role: 'user',
      content: userMessage,
      createdAt: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, tempUserMessage])

    setSendError(null)
    let cid = conversationId ?? createdId.current

    try {
      if (!cid) {
        cid = await createConversation(topic as string)
        // Kept for a retry; shown as the current conversation once the answer is saved.
        createdId.current = cid
      }
      const streamResponse = await csrfFetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: cid,
          content: userMessage,
        }),
      })

      if (!streamResponse.ok || !streamResponse.body) {
        // Quota, rate limit or an unavailable coach: the server says which, in words for people.
        const body = await streamResponse.json().catch(() => null)
        throw new Error(body?.message || body?.error || 'The coach could not answer just now. Please try again.')
      }

      setIsStreaming(true)
      setStreamingMessage('')

      const reader = streamResponse.body.getReader()
      const decoder = new TextDecoder()
      let accumulatedContent = ''
      let buffered = ''
      let failure: string | null = null

      // Events can be split across network chunks, so complete lines are taken from a buffer.
      read: while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffered += decoder.decode(value, { stream: true })
        const lines = buffered.split('\n')
        buffered = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6)
          if (data === '[DONE]') break read
          try {
            const parsed = JSON.parse(data)
            if (parsed.error) failure = parsed.error
            if (parsed.content) {
              accumulatedContent += parsed.content
              setStreamingMessage(accumulatedContent)
            }
          } catch {
            // Ignore a malformed event; the saved conversation is reloaded below.
          }
        }
      }

      setIsStreaming(false)
      setStreamingMessage('')
      if (failure) throw new Error(failure)
      // The question and answer were saved together by the server; show the saved copy.
      if (cid !== conversationId) setConversationId(cid)
      await fetchMessages(cid)
      // One message used; the remaining count shown on the page comes from the shared cache.
      void queryClient.invalidateQueries({ queryKey: AI_QUOTAS_KEY })
    } catch (error) {
      // Nothing was saved or charged. Put the question back so it can be sent again.
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMessage.id))
      setInput(userMessage)
      setSendError(error instanceof Error ? error.message : 'The coach could not answer just now. Please try again.')
    } finally {
      setIsStreaming(false)
      setLoading(false)
    }
	  }

	  // Topic selection view
	  if (!conversationId && !topic) {
	    return (
	      <div className="max-w-2xl mx-auto p-6 bg-surface rounded-lg shadow-lg">
        <h1 className="text-2xl font-bold text-fg mb-6">Ask your fitness coach</h1>

        {recent.data && recent.data.length > 0 && (
          <div className="mb-8">
            <h2 className="mb-3 text-lg font-semibold text-fg">Recent conversations</h2>
            <ul className="space-y-2">
              {recent.data.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setTopic(c.topic)
                      setConversationId(c.id)
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 text-left hover:bg-raised"
                  >
                    <span className="min-w-0 truncate font-semibold text-fg">
                      {(c.topic && TOPIC_NAMES[c.topic]) || c.title || 'Conversation'}
                    </span>
                    {c.updatedAt && (
                      <span className="shrink-0 text-sm text-muted">
                        {new Date(c.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <h2 className="mt-8 mb-3 text-lg font-semibold text-fg">Start a new conversation</h2>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-4">
          <button
            onClick={() => startConversation('exercise_form')}
            disabled={loading}
            className="p-6 border-2 border-action-fill/40 rounded-lg hover:bg-action-fill/10 hover:border-action-fill transition-colors disabled:opacity-50"
          >
            <span className="mb-2 block font-bold text-fg">Exercise Form</span>
            <p className="text-sm text-muted">Get guidance on proper technique and form for any exercise</p>
          </button>

          <button
            onClick={() => startConversation('alternative_exercises')}
            disabled={loading}
            className="p-6 border-2 border-success/50 rounded-lg hover:bg-success/10 hover:border-success/50 transition-colors disabled:opacity-50"
          >
            <span className="mb-2 block font-bold text-fg">Alternative Exercises</span>
            <p className="text-sm text-muted">Find substitutes based on equipment, ability, or preference</p>
          </button>

          <button
            onClick={() => startConversation('safety')}
            disabled={loading}
            className="p-6 border-2 border-danger/50 rounded-lg hover:bg-danger/10 hover:border-danger/50 transition-colors disabled:opacity-50"
          >
            <span className="mb-2 block font-bold text-fg">Safety & Injuries</span>
            <p className="text-sm text-muted">Learn about injury prevention and pain management</p>
          </button>

          <button
            onClick={() => startConversation('general')}
            disabled={loading}
            className="p-6 border-2 border-info/40 rounded-lg hover:bg-info/10 hover:border-info/40 transition-colors disabled:opacity-50"
          >
            <span className="mb-2 block font-bold text-fg">General Questions</span>
            <p className="text-sm text-muted">Ask about fitness principles, progression, and motivation</p>
          </button>
        </div>
      </div>
    )
  }

  // Chat view
  return (
    // Fits between the header, the section tabs and (on phones) the bottom bar, so the box to type
    // in stays on screen and only the messages scroll.
    <div className="max-w-2xl mx-auto flex h-[calc(100svh-13.5rem)] min-h-[20rem] lg:h-[calc(100svh-10rem)] flex-col bg-surface rounded-lg shadow-lg">
      {/* Header */}
      <div className="p-6 border-b border-line flex justify-between items-center">
        <h1 className="text-2xl font-bold text-fg">Fitness coach</h1>
        <button
          onClick={() => {
            setConversationId(null)
            setTopic(null)
            createdId.current = null
            setMessages([])
            setEarlierCursor(null)
            void queryClient.invalidateQueries({ queryKey: ['chat-conversations'] })
          }}
          className="px-4 py-2 text-sm bg-raised hover:bg-line rounded-lg transition-colors"
        >
          New Chat
        </button>
      </div>

      {/* Messages */}
      <div ref={messagesRef} className="flex-1 overflow-y-auto p-6 space-y-4">
        {messages.length === 0 ? (
          <div className="text-center text-muted py-8">
            <p>Ask me anything about fitness, form, or training!</p>
          </div>
        ) : (
          <>
          {earlierCursor && (
            <div className="text-center">
              <button
                type="button"
                onClick={loadEarlier}
                disabled={loadingEarlier}
                className="min-h-11 px-4 text-sm font-semibold text-fg underline disabled:opacity-60"
              >
                {loadingEarlier ? 'Loading…' : 'Show earlier messages'}
              </button>
            </div>
          )}
          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-xs lg:max-w-md px-4 py-3 rounded-lg ${
                  message.role === 'user'
                    ? 'bg-action-fill text-on-action rounded-br-none'
                    : 'bg-raised text-fg rounded-bl-none'
                }`}
              >
                {message.role === 'assistant' ? (
                  <div className="prose prose-sm max-w-none prose-headings:mt-3 prose-headings:mb-2 prose-p:my-2">
                    <Markdown>{message.content}</Markdown>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-sm">{message.content}</p>
                )}
              </div>
            </div>
          ))}
          </>
        )}
        {isStreaming && streamingMessage && (
          <div className="flex justify-start">
            <div className="bg-raised text-fg px-4 py-3 rounded-lg rounded-bl-none max-w-xs lg:max-w-md">
              <div className="prose prose-sm max-w-none prose-headings:mt-3 prose-headings:mb-2 prose-p:my-2">
                <Markdown>{streamingMessage}</Markdown>
              </div>
            </div>
          </div>
        )}
        {loading && !isStreaming && (
          <div className="flex justify-start">
            <div className="bg-raised text-fg px-4 py-3 rounded-lg rounded-bl-none">
              <div className="flex gap-2">
                <div className="w-2 h-2 bg-line rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-line rounded-full animate-bounce delay-100"></div>
                <div className="w-2 h-2 bg-line rounded-full animate-bounce delay-200"></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSendMessage} className="p-6 border-t border-line">
        {sendError && (
          <p role="alert" className="mb-3 rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-fg">
            {sendError}
          </p>
        )}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything..."
            aria-label="Your question for the coach"
            maxLength={MAX_CHAT_MESSAGE_LENGTH}
            className="flex-1 px-4 py-2 border border-line rounded-lg"
            disabled={loading || isStreaming}
          />
          <button
            type="submit"
            disabled={loading || isStreaming || !input.trim()}
            className="px-6 py-2 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold"
          >
            {isStreaming ? 'Thinking...' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  )
}
