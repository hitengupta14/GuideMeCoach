import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Teach tailwind-merge the design system's type sizes, so text-title and text-fg are not
// mistaken for two colours (it would otherwise drop one of them).
const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['metric', 'display', 'title', 'heading'] }],
    },
  },
})

/** Joins class names and lets later Tailwind classes win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs))
}
