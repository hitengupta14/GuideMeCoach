// Imported first by every test file, before anything reads the environment.
const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('Set TEST_DATABASE_URL to an empty Postgres database whose name contains "test".')
// The database is wiped before each run, so refuse anything that does not look disposable.
if (!new URL(url).pathname.includes('test')) {
  throw new Error('Refusing to run: the TEST_DATABASE_URL database name must contain "test".')
}

Object.assign(process.env, {
  DATABASE_URL: url,
  NODE_ENV: 'test',
  JWT_SECRET: 'test-secret-test-secret-test-secret',
  RAZORPAY_KEY_ID: 'rzp_test_unit',
  RAZORPAY_KEY_SECRET: 'unit-key-secret',
  RAZORPAY_WEBHOOK_SECRET: 'unit-webhook-secret',
  CRON_SECRET: 'unit-cron-secret',
})
// Empty, not deleted: src/db/index.ts loads .env with dotenv, which fills in any variable that is
// missing but never overwrites one that is set. Deleting them let the real keys back in.
for (const key of ['RESEND_API_KEY', 'OPENAI_API_KEY', 'SENTRY_DSN', 'NEXT_PUBLIC_SENTRY_DSN', 'DATADOG_API_KEY', 'MEDICAL_PLANS_ENABLED']) {
  process.env[key] = ''
}

export const TEST_DATABASE_URL = url
