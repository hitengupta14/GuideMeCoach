#!/usr/bin/env node
// Checks the AI keys in the environment without printing them: for each provider with a key, sends
// one tiny JSON request through the same OpenAI-compatible API the app uses, and for Gemini lists
// the models the key can use.
//
//   node --env-file=.env scripts/check-ai-providers.mjs
//
// Each check costs a few tokens.
import OpenAI from 'openai'

const providers = [
  {
    name: 'openai',
    key: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  },
  {
    name: 'gemini',
    key: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    baseURL: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/',
  },
]

let failed = false
for (const p of providers) {
  if (!p.key) {
    console.log(`${p.name}: no key set, skipped`)
    continue
  }
  if (p.name === 'gemini' && !process.env.GEMINI_BASE_URL) {
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
        headers: { 'x-goog-api-key': p.key },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`)
      const names = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace('models/', ''))
        .filter((n) => n.startsWith('gemini'))
      console.log(`gemini: the key can use ${names.length} chat models:\n  ${names.join('\n  ')}`)
      if (!names.includes(p.model)) console.log(`gemini: GEMINI_MODEL "${p.model}" is not in that list`)
    } catch (error) {
      console.log(`gemini: could not list models: ${error.message}`)
    }
  }

  const client = new OpenAI({ apiKey: p.key, baseURL: p.baseURL, maxRetries: 0 })
  const started = Date.now()
  try {
    const body = {
      model: p.model,
      messages: [{ role: 'user', content: 'Reply with this JSON only: {"ok": true}' }],
      max_tokens: p.name === 'gemini' ? 2100 : 50,
      response_format: { type: 'json_object' },
    }
    if (p.name === 'gemini') body.reasoning_effort = process.env.GEMINI_REASONING_EFFORT || 'low'
    const completion = await client.chat.completions.create(body, { timeout: 30_000 })
    const text = completion.choices[0]?.message?.content || ''
    const ok = JSON.parse(text)?.ok === true
    console.log(`${p.name}: ${ok ? 'works' : 'answered, but not with the expected JSON'} (model ${p.model}, ${Date.now() - started} ms, ${completion.usage?.total_tokens ?? '?'} tokens)`)
    if (!ok) failed = true
  } catch (error) {
    failed = true
    console.log(`${p.name}: failed (model ${p.model}): ${error.message}`)
  }
}
process.exit(failed ? 1 : 0)
