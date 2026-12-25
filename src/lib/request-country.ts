import 'server-only'

import type { NextRequest } from 'next/server'
import { logger } from '@/lib/logger'

/**
 * The two-letter country of the connection, from the hosting provider's header. Vercel sets
 * x-vercel-ip-country; Cloudflare sets cf-ipcountry. In development, TEST_COUNTRY overrides it.
 */
export function detectCountryFromRequest(req: NextRequest | Request): string | null {
  if (process.env.NODE_ENV === 'development' && process.env.TEST_COUNTRY) {
    logger.info('[Pricing] Using TEST_COUNTRY override', { testCountry: process.env.TEST_COUNTRY })
    return process.env.TEST_COUNTRY.toUpperCase()
  }
  const country = req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || req.headers.get('x-country')
  return country ? country.toUpperCase() : null
}
