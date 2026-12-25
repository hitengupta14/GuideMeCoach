/**
 * Features the phone app does not show yet.
 *
 * Wearables (MOB-02): the Fitbit and Google Fit connections were placeholders, and Google Fit is
 * being retired. The screen stays registered, so an old link opens a clear message, but nothing
 * leads to it. The server refuses wearables too unless ENABLE_WEARABLES is "true".
 */
export const WEARABLES_ENABLED = false;

/**
 * Admin screens (MOB-03): left out of store builds, where eas.json sets EXPO_PUBLIC_INCLUDE_ADMIN=0.
 * Admins use the web admin, which works on phones. Development and preview builds keep them.
 */
export const ADMIN_IN_APP = process.env.EXPO_PUBLIC_INCLUDE_ADMIN !== '0';
