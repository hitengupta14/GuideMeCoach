import {
  CalendarCheck,
  ClipboardList,
  Dumbbell,
  LineChart,
  MessageCircle,
  type LucideIcon,
} from 'lucide-react'

/**
 * The five destinations (docs/audit/REDESIGN_STRATEGY.md). Each absorbs older pages as
 * sections, so every feature stays one tap from its destination.
 */
export type DestinationKey = 'today' | 'plan' | 'train' | 'progress' | 'coach'

export type Section = { label: string; href: string; match?: string[] }

export type Destination = {
  key: DestinationKey
  label: string
  href: string
  icon: LucideIcon
  sections: Section[]
}

export const DESTINATIONS: Destination[] = [
  { key: 'today', label: 'Today', href: '/today', icon: CalendarCheck, sections: [{ label: 'Today', href: '/today' }] },
  {
    key: 'plan',
    label: 'Plan',
    href: '/planner/unified',
    icon: ClipboardList,
    sections: [
      { label: 'Your plan', href: '/planner/unified', match: ['/planner/unified', '/planner/ai', '/planner/view'] },
      { label: 'History', href: '/planner/history' },
    ],
  },
  {
    key: 'train',
    label: 'Train',
    href: '/workouts',
    icon: Dumbbell,
    sections: [
      { label: 'Log a workout', href: '/workouts' },
      { label: 'Exercises', href: '/exercises' },
      { label: 'Body map', href: '/body-map' },
      { label: 'Saved', href: '/favorites' },
    ],
  },
  {
    key: 'progress',
    label: 'Progress',
    href: '/progress',
    icon: LineChart,
    sections: [
      { label: 'Overview', href: '/progress' },
      { label: 'Calendar and goals', href: '/progress-v2' },
      { label: 'Recovery', href: '/recovery' },
      { label: 'Achievements', href: '/achievements' },
    ],
  },
  {
    key: 'coach',
    label: 'Coach',
    href: '/chat',
    icon: MessageCircle,
    sections: [
      { label: 'Chat', href: '/chat' },
      { label: 'Insights', href: '/ai-insights' },
      { label: 'Form check', href: '/form-feedback' },
    ],
  },
]

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(prefix + '/')
}

function sectionMatches(pathname: string, section: Section) {
  return (section.match ?? [section.href]).some((prefix) => matches(pathname, prefix))
}

/** The destination and section a page belongs to, or null for pages outside the five. */
export function locate(pathname: string | null): { destination: Destination; section: Section | null } | null {
  if (!pathname) return null
  for (const destination of DESTINATIONS) {
    const section = destination.sections.find((s) => sectionMatches(pathname, s))
    if (section) return { destination, section }
    if (matches(pathname, destination.href)) return { destination, section: null }
  }
  return null
}
