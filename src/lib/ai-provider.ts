import OpenAI from 'openai'
import type {
  ChatCompletion,
  ChatCompletionChunk,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionCreateParamsStreaming,
} from 'openai/resources/chat/completions'
import type { ReasoningEffort } from 'openai/resources/shared'
import { logger } from './logger'

/**
 * The AI providers behind every model call: OpenAI and Google Gemini.
 *
 * Gemini is reached through its OpenAI-compatible endpoint, so both speak the same chat
 * completions API through the one SDK; no second client library.
 *
 * Settings (server environment):
 *   OPENAI_API_KEY, OPENAI_MODEL (default gpt-4o-mini), OPENAI_BASE_URL (optional)
 *   GEMINI_API_KEY, GEMINI_MODEL (default gemini-3.5-flash), GEMINI_BASE_URL (optional)
 *   GEMINI_REASONING_EFFORT   how much Gemini thinks before answering: none, low (default),
 *                             medium, high, or "default" to leave it to the model
 *   AI_PROVIDER               openai or gemini: which to ask first. Default: OpenAI if its key
 *                             is set, otherwise Gemini.
 *   AI_FALLBACK               "off" to stop the second provider answering when the first fails.
 *                             With both keys set, a call that fails (error or timeout) is tried
 *                             once on the other provider.
 */

export type AIProviderName = 'openai' | 'gemini'

const DEFAULT_MODEL: Record<AIProviderName, string> = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-3.5-flash',
}
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/'

// Gemini's recent models think before answering, and that thinking is counted in max_tokens. Extra
// room keeps a reply sized for OpenAI from being cut off mid-answer.
const GEMINI_THINKING_HEADROOM = 2048

type Provider = { name: AIProviderName; model: string; client: OpenAI }

function keyFor(name: AIProviderName): string {
  return (name === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY)?.trim() || ''
}

const clients = new Map<string, OpenAI>()

function clientFor(name: AIProviderName): OpenAI {
  const apiKey = keyFor(name)
  const baseURL = name === 'gemini' ? process.env.GEMINI_BASE_URL || GEMINI_BASE_URL : process.env.OPENAI_BASE_URL || undefined
  const cacheKey = `${name}|${baseURL ?? ''}|${apiKey}`
  let client = clients.get(cacheKey)
  if (!client) {
    // One retry on the same provider; after that the next provider is quicker than waiting.
    client = new OpenAI({ apiKey, baseURL, maxRetries: 1 })
    clients.set(cacheKey, client)
  }
  return client
}

function modelFor(name: AIProviderName): string {
  return (name === 'openai' ? process.env.OPENAI_MODEL : process.env.GEMINI_MODEL)?.trim() || DEFAULT_MODEL[name]
}

/** The configured providers, in the order they are asked. Empty when no key is set. */
export function aiProviders(): Array<{ name: AIProviderName; model: string }> {
  return providerOrder().map(({ name, model }) => ({ name, model }))
}

function providerOrder(): Provider[] {
  const choice = process.env.AI_PROVIDER?.trim().toLowerCase()
  const first: AIProviderName = choice === 'gemini' || choice === 'openai' ? choice : keyFor('openai') ? 'openai' : 'gemini'
  const second: AIProviderName = first === 'openai' ? 'gemini' : 'openai'
  let names = [first, second].filter((name) => keyFor(name))
  if (process.env.AI_FALLBACK?.trim().toLowerCase() === 'off') names = names.slice(0, 1)
  return names.map((name) => ({ name, model: modelFor(name), client: clientFor(name) }))
}

/** True when at least one provider has a key. */
export function isAIConfigured(): boolean {
  return providerOrder().length > 0
}

/** The model asked first, for usage logs and cache keys ("gemini-3.5-flash", "gpt-4o-mini"). */
export function getAIModel(): string {
  const first = providerOrder()[0]
  return first ? first.model : DEFAULT_MODEL.openai
}

/** Adjusts a request for what the provider accepts. The caller's intent stays the same. */
function forProvider<P extends { max_tokens?: number | null; presence_penalty?: number | null; frequency_penalty?: number | null }>(
  name: AIProviderName,
  params: P
): P {
  if (name !== 'gemini') return params
  // The OpenAI-compatible endpoint does not take the penalty settings.
  const { presence_penalty: _presence, frequency_penalty: _frequency, ...rest } = params
  const adjusted = { ...rest } as P & { reasoning_effort?: ReasoningEffort }
  if (typeof params.max_tokens === 'number') adjusted.max_tokens = params.max_tokens + GEMINI_THINKING_HEADROOM
  const effort = (process.env.GEMINI_REASONING_EFFORT?.trim().toLowerCase() || 'low') as ReasoningEffort | 'default'
  if (effort !== 'default') adjusted.reasoning_effort = effort
  return adjusted
}

type RequestOptions = { timeout?: number; signal?: AbortSignal }
type Params<P> = Omit<P, 'model' | 'stream'> & { model?: string }

async function withProviders<T>(feature: string, call: (provider: Provider) => Promise<T>): Promise<T> {
  const providers = providerOrder()
  if (providers.length === 0) throw new Error('No AI provider is configured (set OPENAI_API_KEY or GEMINI_API_KEY).')
  let lastError: unknown
  for (const [index, provider] of providers.entries()) {
    try {
      return await call(provider)
    } catch (error) {
      lastError = error
      // A request the caller cancelled is not retried elsewhere.
      if ((error as { name?: string })?.name === 'AbortError') throw error
      const next = providers[index + 1]
      logger.warn(next ? 'AI provider failed; trying the next one' : 'AI provider failed', {
        feature,
        provider: provider.name,
        model: provider.model,
        next: next?.name,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  throw lastError
}

/**
 * One chat completion from the first provider that answers. The reply's `model` and `provider`
 * say which one did.
 */
export function createCompletion(
  params: Params<ChatCompletionCreateParamsNonStreaming>,
  options?: RequestOptions
): Promise<ChatCompletion & { provider: AIProviderName }> {
  return withProviders('completion', async (provider) => {
    const completion = await provider.client.chat.completions.create(
      forProvider(provider.name, { ...params, model: provider.model, stream: false }),
      options
    )
    return Object.assign(completion, { model: provider.model, provider: provider.name })
  })
}

/**
 * A streamed chat completion. Falls back to the next provider only when the stream cannot be
 * opened: once text has started arriving the reply stays with that provider.
 */
export function createCompletionStream(
  params: Params<ChatCompletionCreateParamsStreaming>,
  options?: RequestOptions
): Promise<AsyncIterable<ChatCompletionChunk>> {
  return withProviders('stream', (provider) =>
    provider.client.chat.completions.create(forProvider(provider.name, { ...params, model: provider.model, stream: true }), options)
  )
}
