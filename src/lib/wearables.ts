import { NextResponse } from 'next/server'

/**
 * Wearable connections are hidden until they are rebuilt (MOB-02): the Fitbit and Google Fit
 * connections were placeholders, and Google Fit is being retired. They are on only where
 * ENABLE_WEARABLES is "true". Stored connections and readings are kept, account deletion still
 * removes them, and disconnecting always works, so anyone who connected before can revoke access.
 */
export function wearablesEnabled(): boolean {
  return process.env.ENABLE_WEARABLES === 'true'
}

/** The answer every wearables route gives while the feature is hidden. */
export function wearablesUnavailable() {
  return NextResponse.json(
    { success: false, error: 'Wearable connections are not available yet.', code: 'WEARABLES_UNAVAILABLE' },
    { status: 404 }
  )
}
