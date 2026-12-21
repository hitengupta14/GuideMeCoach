import type { Config } from 'tailwindcss'
import plugin from 'tailwindcss/plugin'
import { colors as tokenColors, hexToChannels, type ColorRole } from './src/design/tokens'

const roles = Object.keys(tokenColors.light) as ColorRole[]
const cssVars = (theme: 'light' | 'dark') =>
  Object.fromEntries(roles.map((role) => [`--c-${role}`, hexToChannels(tokenColors[theme][role])]))
// Semantic colours (bg-surface, text-muted, border-strong ...) that follow the active theme.
const semanticColors = Object.fromEntries(roles.map((role) => [role, `rgb(var(--c-${role}) / <alpha-value>)`]))

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: '1rem',
        sm: '1.25rem',
        lg: '2rem',
      },
      screens: {
        '2xl': '80rem',
      },
    },
    extend: {
      // A bare `border` or `divide-y` uses the theme's line colour, so it follows light and dark.
      borderColor: { DEFAULT: 'rgb(var(--c-line))' },
      colors: {
        ...semanticColors,
        // Legacy scales: still used by pages not yet moved to the semantic colours above.
        primary: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        secondary: {
          50: '#faf5ff',
          100: '#f3e8ff',
          200: '#e9d5ff',
          300: '#d8b4fe',
          400: '#c084fc',
          500: '#a855f7',
          600: '#9333ea',
          700: '#7e22ce',
          800: '#6b21a8',
          900: '#581c87',
          950: '#3b0764',
        },
      },
      fontFamily: {
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-body)', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        // Type scale from the specification: [size, line height]
        metric: ['3.5rem', { lineHeight: '3.5rem', fontWeight: '700' }],
        display: ['2.5rem', { lineHeight: '2.75rem', fontWeight: '700' }],
        title: ['1.75rem', { lineHeight: '2.125rem', fontWeight: '700' }],
        heading: ['1.25rem', { lineHeight: '1.75rem', fontWeight: '600' }],
      },
      borderRadius: {
        control: '6px',
        panel: '10px',
      },
      maxWidth: {
        content: '70rem',
        reading: '42.5rem',
      },
      transitionDuration: {
        feedback: '120ms',
        panel: '200ms',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic': 'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': cssVars('light'),
        '.dark': cssVars('dark'),
      })
    }),
  ],
}
export default config
