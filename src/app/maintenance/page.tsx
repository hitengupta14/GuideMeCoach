export const metadata = {
  title: 'Down for maintenance - GuideMeCoach',
}

/** Shown to everyone but admins while an admin has maintenance mode on (ADM-02). */
export default function MaintenancePage() {
  return (
    <main className="min-h-screen bg-raised flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-surface rounded-lg shadow-lg p-8">
        <h1 className="text-2xl font-bold text-fg mb-3">GuideMeCoach is down for maintenance</h1>
        <p className="text-muted">
          We are making changes and will be back shortly. Your plans and workout history are safe. Reload this page in a few minutes.
        </p>
      </div>
    </main>
  )
}
