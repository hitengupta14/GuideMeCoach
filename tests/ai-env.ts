// Points the OpenAI client at a fake model server on this machine (see tests/fake-model.ts).
// Imported after ./env and before any app module, because the client reads these when it loads.
export const FAKE_MODEL_PORT = 41000 + (process.pid % 20000)
Object.assign(process.env, {
  OPENAI_API_KEY: 'test-key',
  OPENAI_BASE_URL: `http://127.0.0.1:${FAKE_MODEL_PORT}/v1`,
  OPENAI_MODEL: 'fake-model',
})
