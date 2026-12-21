// ESLint flat config (Next.js 16 removed `next lint`). Replaces .eslintrc.json with the same rules.
import { defineConfig, globalIgnores } from 'eslint/config'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'

export default defineConfig([
  ...nextCoreWebVitals,
  {
    rules: {
      'react/no-unescaped-entities': 'off',
      // Temporary (Next 16 upgrade): many pages load data with setState inside a mount effect.
      // Stages 3-4 move those pages to React Query; then raise this back to an error.
      'react-hooks/set-state-in-effect': 'warn',
      // Browser alert/confirm/prompt: use Notice, toast or useConfirm from components/ui (UX-09).
      'no-alert': 'warn',
    },
  },
  {
    // Pages already moved to the design system must not go back to raw browser dialogs.
    files: ['src/components/ui/**', 'src/app/settings/**', 'src/app/pricing/**'],
    rules: { 'no-alert': 'error' },
  },
  // The mobile app has its own ESLint setup; build output is not source.
  globalIgnores(['mobile/**', '.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
])
