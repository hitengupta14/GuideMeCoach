import Link from 'next/link'

interface AlternativesProps {
  slug: string
  alternatives?: {
    easier?: string[]
    harder?: string[]
    equipment_free?: string[]
    same_level?: string[]
  }
}

function getExerciseName(exerciseSlug: string) {
  // Convert slug to display name (e.g., 'incline-barbell-bench-press' -> 'Incline Barbell Bench Press')
  return exerciseSlug
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function AlternativeSection({
  title,
  items,
  icon,
  color,
}: {
  title: string
  items?: string[]
  icon: string
  color: string
}) {
  if (!items || items.length === 0) return null

  return (
    <div className="space-y-3">
      <h4 className={`font-semibold ${color} mb-3 flex items-center gap-2`}>
        <span className="text-lg">{icon}</span>
        {title}
      </h4>
      <div className="space-y-2">
        {items.map((item) => (
          <Link
            key={item}
            href={`/exercises/${item}`}
            className="block p-3 bg-raised hover:bg-action-fill/10 rounded-lg border border-line hover:border-line transition"
          >
            <div className="text-sm font-medium text-fg hover:text-action">
              {getExerciseName(item)}
            </div>
            <div className="text-xs text-muted">View details →</div>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function ExerciseAlternatives({ slug, alternatives }: AlternativesProps) {
  if (!alternatives || Object.values(alternatives).every(arr => !arr || arr.length === 0)) {
    return null
  }

  return (
    <section className="bg-surface rounded-2xl border border-line shadow-sm p-6">
      <h3 className="text-2xl font-bold text-fg mb-6">Exercise Alternatives</h3>

      <div className="space-y-8">
        <AlternativeSection
          title="Easier Variations"
          items={alternatives.easier}
          icon=""
          color="text-success"
        />

        <AlternativeSection
          title="Harder Variations"
          items={alternatives.harder}
          icon=""
          color="text-caution"
        />

        <AlternativeSection
          title="Equipment-Free Options"
          items={alternatives.equipment_free}
          icon=""
          color="text-info"
        />

        <AlternativeSection
          title="Same Level Alternatives"
          items={alternatives.same_level}
          icon=""
          color="text-action"
        />
      </div>

      <div className="mt-6 p-4 bg-info/10 border border-info/40 rounded-lg">
        <p className="text-sm text-info">
           <span className="font-semibold">Tip:</span>Can't do this exercise? Try one of the alternatives above based on your current fitness level or available equipment.
        </p>
      </div>
    </section>
  )
}
