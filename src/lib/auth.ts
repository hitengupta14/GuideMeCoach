import crypto from 'crypto'

type BcryptModule = typeof import('bcrypt')
let bcryptPromise: Promise<BcryptModule> | null = null

async function loadBcrypt(): Promise<BcryptModule> {
  if (!bcryptPromise) {
    bcryptPromise = import('bcrypt')
  }
  return bcryptPromise
}

// PBKDF2-SHA512 with 210,000 rounds, the OWASP recommendation for this hash.
// Stored as "pbkdf2_sha512:<rounds>:<salt>:<hash>". Older hashes are "<salt>:<hash>" with
// 100,000 rounds; they still verify and are upgraded at the next successful login.
const PBKDF2_ROUNDS = 210_000
const LEGACY_PBKDF2_ROUNDS = 100_000
const PREFIX = 'pbkdf2_sha512'

function pbkdf2(password: string, salt: string, rounds: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, rounds, 64, 'sha512', (err, derived) => (err ? reject(err) : resolve(derived)))
  })
}

/**
 * Hash a password using PBKDF2
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = (await pbkdf2(password, salt, PBKDF2_ROUNDS)).toString('hex')
  return [PREFIX, String(PBKDF2_ROUNDS), salt, hash].join(':')
}

/** True when a stored hash uses an older or weaker format and should be replaced. */
export function passwordNeedsRehash(passwordHash: string): boolean {
  const parts = passwordHash.split(':')
  return !(parts.length === 4 && parts[0] === PREFIX && Number(parts[1]) >= PBKDF2_ROUNDS)
}

/**
 * Verify a password against its hash
 * Supports bcrypt, the current PBKDF2 format and the older PBKDF2 format
 */
export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  // Check if it's a bcrypt hash (starts with $2a$, $2b$, or $2y$)
  if (passwordHash.startsWith('$2a$') || passwordHash.startsWith('$2b$') || passwordHash.startsWith('$2y$')) {
    try {
      const mod = await loadBcrypt()
      const bcrypt = (mod as any).default ?? mod
      return await bcrypt.compare(password, passwordHash)
    } catch (error) {
      console.error('Bcrypt verification error:', error)
      return false
    }
  }
  
  // PBKDF2: current format (prefix:rounds:salt:hash) or older format (salt:hash).
  const parts = passwordHash.split(':')
  let rounds = LEGACY_PBKDF2_ROUNDS
  let salt: string | undefined
  let hash: string | undefined
  if (parts.length === 4 && parts[0] === PREFIX) {
    rounds = Number(parts[1])
    salt = parts[2]
    hash = parts[3]
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10_000_000) return false
  } else if (parts.length === 2) {
    salt = parts[0]
    hash = parts[1]
  }
  if (!salt || !hash) return false

  try {
    const derived = await pbkdf2(password, salt, rounds)
    const expected = Buffer.from(hash, 'hex')
    return expected.length === derived.length && crypto.timingSafeEqual(expected, derived)
  } catch (error) {
    console.error('PBKDF2 verification error:', error)
    return false
  }
}

/**
 * Generate a session token
 */
export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
}

/**
 * Validate password strength
 */
export function validatePasswordStrength(password: string): {
  valid: boolean
  errors: string[]
} {
  const errors: string[] = []

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters')
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain uppercase letter')
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain lowercase letter')
  }
  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain number')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}
