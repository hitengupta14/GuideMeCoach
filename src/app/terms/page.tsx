import { REFUND_POLICY } from '@/lib/plans'

const LAST_UPDATED = '2026-12-25'

export default function TermsPage() {
  const lastUpdated = LAST_UPDATED

  return (
    <div className="min-h-screen py-12 px-4">
      <div className="max-w-3xl mx-auto bg-surface rounded-xl shadow p-8">
        <h1 className="text-3xl font-bold text-fg mb-2">
          Terms of Service
        </h1>
        <p className="text-sm text-muted mb-6">
          Last updated: {lastUpdated}
        </p>

        <div className="space-y-6 text-fg leading-relaxed">
          <p>
            These Terms govern your use of GuideMeCoach. This page is a starter
            template and should be reviewed by qualified legal counsel before
            production use.
          </p>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">1. Use of Service</h2>
            <p>
              You agree to use the service lawfully and not to abuse, reverse
              engineer, or disrupt the platform.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">2. Premium passes</h2>
            <p>
              Premium is a prepaid pass for one month or one year, paid once. It does not renew and you
              are never charged again unless you buy another pass. In India you pay in rupees; elsewhere
              in US dollars. The price is shown before you pay. {REFUND_POLICY} Premium is bought on the
              website or in the Android app; a pass works on every device you sign in on.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">3. Disclaimer</h2>
            <p>
              The service provides general fitness information and is not a
              substitute for professional medical advice. AI plans and answers are generated
              automatically and can be wrong. They do not diagnose injuries or conditions; if
              something hurts or you have a health condition, get it assessed by a qualified
              professional.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">4. Limitation of Liability</h2>
            <p>
              To the maximum extent permitted by law, GuideMeCoach is not liable
              for indirect or consequential damages arising from use of the
              service.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
