const LAST_UPDATED = '2026-02-04'

export default function MedicalDisclaimerPage() {
  const lastUpdated = LAST_UPDATED

  return (
    <div className="min-h-screen py-12 px-4">
      <div className="max-w-3xl mx-auto bg-surface rounded-xl shadow p-8">
        <h1 className="text-3xl font-bold text-fg mb-2">
          Medical Disclaimer
        </h1>
        <p className="text-sm text-muted mb-6">
          Last updated: {lastUpdated}
        </p>

        <div className="space-y-6 text-fg leading-relaxed">
          <p>
            GuideMeCoach provides general fitness information and does not
            provide medical advice. Always consult a qualified healthcare
            professional before starting any new exercise program, especially if
            you have a medical condition or injury.
          </p>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">Red Flags</h2>
            <p>
              Stop exercising and seek medical help if you experience chest pain,
              dizziness, shortness of breath, numbness, severe pain, or any
              concerning symptoms.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">Personal Responsibility</h2>
            <p>
              You are responsible for your own health decisions and for using
              safe technique, appropriate loads, and proper supervision when
              needed.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
