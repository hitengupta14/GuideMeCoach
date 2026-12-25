// OpenAI and Gemini behind one provider layer: Gemini alone, the order they are asked in, and the
// second answering when the first fails. Two local servers stand in for the providers.
import './env'
import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { generateChatResponse, generateStreamingChatResponse } from '@/lib/ai'
import { aiProviders } from '@/lib/ai-provider'

type Seen = { path: string; auth: string; body: any }
function fakeProvider(name: string) {
  const state = { fail: false, seen: [] as Seen[], port: 0 }
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      const body = JSON.parse(raw || '{}')
      state.seen.push({ path: req.url || '', auth: String(req.headers.authorization || ''), body })
      if (state.fail) {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: `${name} is down` } }))
        return
      }
      if (body.stream) {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: body.model, choices: [{ index: 0, delta: { content: `from ${name}` }, finish_reason: null }] })}\n\n`)
        res.end('data: [DONE]\n\n')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 0, model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: `from ${name}` }, finish_reason: 'stop' }], usage: { total_tokens: 7 } }))
    })
  })
  return { state, server }
}

const openai = fakeProvider('openai')
const gemini = fakeProvider('gemini')
const listen = (s: http.Server) => new Promise<number>((resolve) => s.listen(0, '127.0.0.1', () => resolve((s.address() as any).port)))
const KEYS = ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL', 'GEMINI_API_KEY', 'GEMINI_BASE_URL', 'GEMINI_MODEL', 'GEMINI_REASONING_EFFORT', 'AI_PROVIDER', 'AI_FALLBACK']

before(async () => {
  openai.state.port = await listen(openai.server)
  gemini.state.port = await listen(gemini.server)
})
after(() => {
  openai.server.close()
  gemini.server.close()
})
beforeEach(() => {
  for (const k of KEYS) delete process.env[k]
  for (const p of [openai, gemini]) {
    p.state.fail = false
    p.state.seen = []
  }
})

function useOpenAI() {
  Object.assign(process.env, { OPENAI_API_KEY: 'openai-key', OPENAI_BASE_URL: `http://127.0.0.1:${openai.state.port}/v1`, OPENAI_MODEL: 'gpt-test' })
}
function useGemini() {
  Object.assign(process.env, { GEMINI_API_KEY: 'gemini-key', GEMINI_BASE_URL: `http://127.0.0.1:${gemini.state.port}/v1beta/openai/`, GEMINI_MODEL: 'gemini-test' })
}
const ask = () => generateChatResponse([{ role: 'user', content: 'How many rest days?' }])

test('Gemini alone answers, with a request it accepts', async () => {
  useGemini()
  assert.deepEqual(aiProviders(), [{ name: 'gemini', model: 'gemini-test' }])
  const result = await ask()
  assert.deepEqual(result.ok && [result.text, result.model], ['from gemini', 'gemini-test'])
  const [call] = gemini.state.seen
  assert.equal(call.path, '/v1beta/openai/chat/completions')
  assert.equal(call.auth, 'Bearer gemini-key')
  assert.equal(call.body.model, 'gemini-test')
  // No penalty settings; room for thinking on top of the reply's own limit; light thinking.
  assert.equal('presence_penalty' in call.body || 'frequency_penalty' in call.body, false)
  assert.equal(call.body.max_tokens, 700 + 2048)
  assert.equal(call.body.reasoning_effort, 'low')
})

test('OpenAI is asked first by default, and AI_PROVIDER changes the order', async () => {
  useOpenAI()
  useGemini()
  assert.deepEqual(aiProviders().map((p) => p.name), ['openai', 'gemini'])
  const first = await ask()
  assert.equal(first.ok && first.model, 'gpt-test')
  assert.equal(gemini.state.seen.length, 0)
  // OpenAI's request is unchanged.
  assert.equal(openai.state.seen[0].body.presence_penalty, 0.1)
  assert.equal(openai.state.seen[0].body.max_tokens, 700)

  process.env.AI_PROVIDER = 'gemini'
  const result = await ask()
  assert.equal(result.ok && result.model, 'gemini-test')
})

test('when the first provider fails the other answers, unless fallback is off', async () => {
  useOpenAI()
  useGemini()
  openai.state.fail = true
  const result = await ask()
  assert.deepEqual(result.ok && [result.text, result.model], ['from gemini', 'gemini-test'])

  const stream = await generateStreamingChatResponse([{ role: 'user', content: 'Hi' }])
  assert.match(await new Response(stream).text(), /from gemini/)

  process.env.AI_FALLBACK = 'off'
  const failed = await ask()
  assert.equal(failed.ok, false)
})

test('with no key at all, AI reports itself not configured', async () => {
  const result = await ask()
  assert.deepEqual(result, { ok: false, reason: 'not_configured' })
})
