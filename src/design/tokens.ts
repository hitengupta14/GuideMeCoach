/**
 * Design tokens ("Chalk & Iron", docs/audit/DESIGN_SYSTEM_SPECIFICATION.md).
 *
 * The one source for colour. tailwind.config.ts turns these into CSS variables for
 * both themes, and tests/design-tokens.test.ts checks every pair listed in CONTRAST_PAIRS.
 * Components use role names (bg-surface, text-muted, bg-action-fill), never raw colours.
 *
 * No imports: Tailwind loads this file while building the config.
 */

export type ColorRole =
  | 'canvas'
  | 'surface'
  | 'raised'
  | 'line'
  | 'fg'
  | 'muted'
  | 'action'
  | 'action-fill'
  | 'on-action'
  | 'info'
  | 'success'
  | 'caution'
  | 'danger'
  | 'danger-fill'
  | 'on-danger'
  | 'border-strong'

export const colors: Record<'light' | 'dark', Record<ColorRole, string>> = {
  dark: {
    canvas: '#0E1518',
    surface: '#162024',
    raised: '#1F2C31',
    line: '#2C3B40', // dividers between areas; decorative, so no contrast minimum
    fg: '#EDF2EF',
    muted: '#A3B3B1',
    action: '#FFB224', // marigold: links, icons and focus on dark surfaces
    'action-fill': '#FFB224',
    'on-action': '#1A1200',
    info: '#6CC5D9',
    success: '#62D49A',
    caution: '#F5D04C',
    danger: '#FF8A7A',
    'danger-fill': '#FF8A7A',
    'on-danger': '#2A0A05',
    'border-strong': '#6B7F80', // control outlines; at least 3:1 on every surface
  },
  light: {
    canvas: '#F3F6F4',
    surface: '#FFFFFF',
    raised: '#E8EDEA',
    line: '#D3DCD8',
    fg: '#11201F',
    muted: '#4A5C5B',
    action: '#8A5200', // marigold is too light for text on white; this darker shade is used instead
    'action-fill': '#FFB224',
    'on-action': '#1A1200',
    info: '#0B647A',
    success: '#14693F',
    caution: '#735300',
    danger: '#B3261E',
    'danger-fill': '#B3261E',
    'on-danger': '#FFFFFF',
    'border-strong': '#6F8180',
  },
}

/** Load colours, used only to show weight on the bar and always next to the number. */
export const plateColors = {
  25: '#E5484D',
  20: '#4C8DF6',
  15: '#F5D04C',
  10: '#3FB97A',
  5: '#EDF2EF',
} as const

/** [foreground, background, minimum ratio]. Text needs 4.5; control borders and icons need 3. */
export const CONTRAST_PAIRS: Array<[ColorRole, ColorRole, number]> = [
  ...(['canvas', 'surface', 'raised'] as const).flatMap((bg) => [
    ['fg', bg, 4.5] as [ColorRole, ColorRole, number],
    ['muted', bg, 4.5] as [ColorRole, ColorRole, number],
    ['action', bg, 4.5] as [ColorRole, ColorRole, number],
    ['info', bg, 4.5] as [ColorRole, ColorRole, number],
    ['success', bg, 4.5] as [ColorRole, ColorRole, number],
    ['caution', bg, 4.5] as [ColorRole, ColorRole, number],
    ['danger', bg, 4.5] as [ColorRole, ColorRole, number],
    ['border-strong', bg, 3] as [ColorRole, ColorRole, number],
  ]),
  ['on-action', 'action-fill', 4.5],
  ['on-danger', 'danger-fill', 4.5],
]

/** "#RRGGBB" to "R G B", the form Tailwind needs to apply opacity to a CSS variable. */
export function hexToChannels(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

/** WCAG 2 contrast ratio between two "#RRGGBB" colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = hexToChannels(hex).split(' ').map((v) => {
      const c = Number(v) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
