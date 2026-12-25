import { UnsubscribeForm } from './UnsubscribeForm'

export const metadata = {
  title: 'Stop news emails - GuideMeCoach',
  description: 'Turn off GuideMeCoach news emails',
}

/**
 * Where a campaign's unsubscribe link lands (ADM-01). The link only opens this page; the
 * button does the change, because mail scanners open links in emails on their own.
 */
export default async function UnsubscribePage(props: { searchParams: Promise<{ u?: string; t?: string }> }) {
  const { u = '', t = '' } = await props.searchParams
  return (
    <main className="min-h-screen bg-raised flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-surface rounded-lg shadow-lg p-8">
        <h1 className="text-2xl font-bold text-fg mb-3">Stop news emails</h1>
        <UnsubscribeForm userId={u} token={t} />
      </div>
    </main>
  )
}
