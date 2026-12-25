const LAST_UPDATED = '2026-12-25'

export default function PrivacyPage() {
  const lastUpdated = LAST_UPDATED

  return (
    <div className="min-h-screen py-12 px-4">
      <div className="max-w-3xl mx-auto bg-surface rounded-xl shadow p-8">
        <h1 className="text-3xl font-bold text-fg mb-2">
          Privacy Policy
        </h1>
        <p className="text-sm text-muted mb-6">
          Last updated: {lastUpdated}
        </p>

        <div className="space-y-6 text-fg leading-relaxed">
          <p>
            This Privacy Policy describes how GuideMeCoach collects, uses, and
            shares information. This page is a starter template and should be
            reviewed by qualified legal counsel before production use.
          </p>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">1. Information We Collect</h2>
            <ul className="list-disc space-y-1 pl-6">
              <li>Account: your email and name, and a password stored only as a one-way hash, or your Google sign-in.</li>
              <li>Fitness profile: age, height, weight, gender, experience, goals, equipment, time available, where you train and your time zone.</li>
              <li>Health information you choose to give: medical conditions, pain areas, pain and soreness notes and body measurements.</li>
              <li>Training records: workouts, sets, plans and weekly check-ins.</li>
              <li>Messages you send the AI coach, and form-check videos you upload.</li>
              <li>Payments: which pass you bought, the amount, its status and Razorpay&apos;s reference numbers. Card and UPI details go to Razorpay; we never see or store them.</li>
              <li>Device and connection: a phone notification token if you allow notifications, the country of your connection (to show prices in rupees or US dollars) and error reports.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">2. How We Use Information</h2>
            <p>
              To provide the service, personalize training guidance, give you the Premium you paid for,
              send the emails you asked for, prevent abuse and fix problems. We do not sell your
              information and do not use it for advertising.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">3. Service Providers</h2>
            <p>We share information only with the providers that run parts of the service, and only what each needs:</p>
            <ul className="list-disc space-y-1 pl-6">
              <li>Supabase stores the database, and Vercel runs the website and server.</li>
              <li>
                OpenAI generates AI plans, coach answers and progress reviews. When you use them, your
                request and the parts of your profile it needs are sent, including health information
                such as conditions and pain areas, so the advice can respect them.
              </li>
              <li>Razorpay takes payments. Resend sends email. Sentry receives error reports, with personal details removed first.</li>
              <li>Google, if you sign in with Google. Expo delivers phone notifications. A storage provider holds form-check videos.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">4. Security</h2>
            <p>
              We use reasonable security measures. No method of transmission or
              storage is 100% secure.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">5. Your Choices</h2>
            <p>
              In Settings you can download your data (Download my data) and delete your account.
              Deleting removes your profile, health information, training records, messages and
              uploads. Records of payments are kept for accounting, with your name and email removed.
              You can turn off news emails in Settings or from the link in any of them.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
