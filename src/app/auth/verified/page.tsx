import Link from 'next/link'

export const metadata = {
  title: 'Email Verified - GuideMeCoach',
  description: 'Email verification status',
}

export default async function VerifiedPage(
  props: {
    searchParams: Promise<{ success?: string; reason?: string }>
  }
) {
  const searchParams = await props.searchParams;
  const success = searchParams.success === 'true'
  const reason = searchParams.reason

  const title = success ? 'Email verified' : 'Verification failed'
  const message = success
    ? 'Your email is verified. You can log in now.'
    : reason === 'expired'
      ? 'This verification link has expired. Please request a new one.'
      : reason === 'invalid'
        ? 'This verification link is invalid. Please request a new one.'
        : 'We could not verify your email. Please request a new verification link.'

  return (
    <div className="min-h-screen bg-raised flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-surface rounded-lg shadow-lg p-8 text-center">
        <div className="text-6xl mb-4">{success ? '' : ''}</div>
        <h1 className="text-2xl font-bold text-fg mb-3">{title}</h1>
        <p className="text-muted mb-6">{message}</p>

        {success ? (
          <Link
            href="/auth/login?verify=1"
            className="w-full inline-flex items-center justify-center bg-action-fill hover:bg-action-fill/90 text-on-action font-semibold py-3 rounded-lg transition"
          >
            Go to Login
          </Link>
        ) : (
          <div className="space-y-3">
            <Link
              href="/auth/resend-verification"
              className="w-full inline-flex items-center justify-center bg-action-fill hover:bg-action-fill/90 text-on-action font-semibold py-3 rounded-lg transition"
            >
              Resend Verification Email
            </Link>
            <Link
              href="/auth/login"
              className="w-full inline-flex items-center justify-center bg-surface border border-line text-fg font-semibold py-3 rounded-lg transition"
            >
              Back to Login
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

