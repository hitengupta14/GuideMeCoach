/**
 * A stand-in for the model provider, so AI routes can be tested for success and failure without
 * a network or a key. Each test sets `fakeModel.reply` to what the next calls should get.
 */
import http from 'node:http'
import { FAKE_MODEL_PORT } from './ai-env'

export type FakeReply =
  | { kind: 'text'; content: string }
  | { kind: 'error'; status: number }
  | { kind: 'stream'; chunks: string[]; failAfter?: boolean }

export const fakeModel = {
  reply: { kind: 'text', content: 'ok' } as FakeReply,
  calls: [] as Array<{ messages: Array<{ role: string; content: string }>; stream?: boolean }>,
}

let server: http.Server | null = null

export function startFakeModel() {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      const parsed = JSON.parse(body || '{}')
      fakeModel.calls.push({ messages: parsed.messages, stream: parsed.stream })
      const reply = fakeModel.reply
      if (reply.kind === 'error') {
        res.writeHead(reply.status, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'fake failure', type: 'invalid_request_error' } }))
        return
      }
      if (reply.kind === 'stream' || parsed.stream) {
        const chunks = reply.kind === 'stream' ? reply.chunks : [reply.content]
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        for (const content of chunks) {
          res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'fake-model', choices: [{ index: 0, delta: { content }, finish_reason: null }] })}\n\n`)
        }
        if (reply.kind === 'stream' && reply.failAfter) {
          setTimeout(() => res.destroy(), 50) // the connection drops after the first words arrived
          return
        }
        res.end('data: [DONE]\n\n')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          id: 'x',
          object: 'chat.completion',
          created: 0,
          model: 'fake-model',
          choices: [{ index: 0, message: { role: 'assistant', content: reply.content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        })
      )
    })
  })
  return new Promise<void>((resolve) => server!.listen(FAKE_MODEL_PORT, '127.0.0.1', () => resolve()))
}

export function stopFakeModel() {
  return new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
}
