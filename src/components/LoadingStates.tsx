export function LoadingSkeleton({ type = 'card' }: { type?: 'card' | 'detail' | 'list' }) {
  if (type === 'card') {
    return (
      <div className="bg-surface rounded-2xl border border-line shadow-sm overflow-hidden animate-pulse">
        <div className="bg-line h-48"></div>
        <div className="p-4 space-y-3">
          <div className="h-6 bg-line rounded w-3/4"></div>
          <div className="h-4 bg-raised rounded w-full"></div>
          <div className="h-4 bg-raised rounded w-5/6"></div>
          <div className="flex gap-2 mt-4">
            <div className="h-8 bg-raised rounded w-20"></div>
            <div className="h-8 bg-raised rounded w-24"></div>
          </div>
        </div>
      </div>
    )
  }

  if (type === 'detail') {
    return (
      <div className="animate-pulse space-y-8">
        <div className="space-y-3">
          <div className="h-8 bg-line rounded w-1/4"></div>
          <div className="h-12 bg-line rounded w-2/3"></div>
        </div>
        <div className="space-y-3">
          <div className="h-6 bg-raised rounded w-1/3"></div>
          <div className="h-4 bg-raised rounded w-full"></div>
          <div className="h-4 bg-raised rounded w-5/6"></div>
        </div>
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-12 bg-raised rounded"></div>
          ))}
        </div>
      </div>
    )
  }

  // list type
  return (
    <div className="space-y-4">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="h-24 bg-raised rounded-lg animate-pulse"></div>
      ))}
    </div>
  )
}

export function ErrorState({ 
  title = 'Something went wrong', 
  message = 'Please try again later',
  action
}: { 
  title?: string
  message?: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="bg-danger/10 border border-danger/50 rounded-2xl p-8 text-center max-w-md mx-auto">
      <h3 className="text-xl font-semibold text-danger mb-2">{title}</h3>
      <p className="text-danger mb-4">{message}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="bg-danger-fill text-on-danger px-6 py-2 rounded-lg hover:bg-danger-fill/90 transition"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

export function EmptyState({ 
  title = 'No results found', 
  message = 'Try adjusting your filters',
  icon = ''
}: { 
  title?: string
  message?: string
  icon?: string
}) {
  return (
    <div className="bg-caution/10 border border-caution/50 rounded-2xl p-8 text-center max-w-md mx-auto">
      <div className="text-5xl mb-4">{icon}</div>
      <h3 className="text-xl font-semibold text-caution mb-2">{title}</h3>
      <p className="text-caution">{message}</p>
    </div>
  )
}
