/**
 * Fails when a tracked file looks like it contains a real secret: a live payment key, an API key,
 * a private key, or a database address with a password. Run in CI (npm run check:secrets).
 * Prints only file and line, never the value.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const PATTERNS: Array<[string, RegExp]> = [
  ['Razorpay live key', /rzp_live_[A-Za-z0-9]{8,}/],
  ['OpenAI key', /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
  ['Resend key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/],
  ['AWS access key', /\bAKIA[A-Z0-9]{16}\b/],
  ['Private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['Sentry auth token', /\bsntrys_[A-Za-z0-9_=-]{20,}/],
  ['Database address with password', /postgres(?:ql)?:\/\/[^:\s/'"`]+:([^@\s'"`]+)@([^/\s'"`:]+)/],
]

// Throwaway values used by local examples and the disposable CI database.
const ALLOWED_PASSWORDS = new Set(['postgres', 'password', 'pass', 'user', 'PASSWORD', '...', '***'])
const SKIP = [/^package-lock\.json$/, /^mobile\/package-lock\.json$/, /\.(png|jpg|jpeg|gif|webp|ico|pdf|ttf|woff2?)$/, /^docs\/audit\//]

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean)
const findings: string[] = []

for (const file of files) {
  if (SKIP.some((re) => re.test(file))) continue
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  text.split('\n').forEach((line, i) => {
    for (const [label, re] of PATTERNS) {
      const match = line.match(re)
      if (!match) continue
      if (label === 'Database address with password') {
        const [, password, host] = match
        // Placeholders such as YOUR_PASSWORD, ${VAR} or <password> are fine.
        if (ALLOWED_PASSWORDS.has(password) || /^[A-Z_]+$/.test(password) || password.startsWith('$') || password.startsWith('<')) continue
        if (!['localhost', '127.0.0.1'].includes(host) && host.includes('example')) continue
      }
      findings.push(`${file}:${i + 1}  ${label}`)
    }
  })
}

if (findings.length) {
  console.error('Possible secrets in tracked files (values not shown):')
  for (const f of findings) console.error(`  ${f}`)
  process.exit(1)
}
console.log(`No secrets found in ${files.length} tracked files.`)
