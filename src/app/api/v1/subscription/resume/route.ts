import { withApiTelemetry } from '@/lib/api-telemetry'
import { passHasNothingToChange } from '@/lib/pass-policy-response'

/** Kept for older app versions. Passes do not renew, so this changes nothing (PAY-07). */
export const POST = withApiTelemetry(passHasNothingToChange, { name: 'v1.subscription.resume' })
