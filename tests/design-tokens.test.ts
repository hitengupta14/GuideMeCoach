import test from 'node:test'
import assert from 'node:assert/strict'
import { colors, CONTRAST_PAIRS, contrastRatio, hexToChannels } from '../src/design/tokens'
import { lightColors, darkColors } from '../mobile/src/theme/colors'

test('every text and control colour meets its contrast minimum in both themes', () => {
  const failures: string[] = []
  for (const theme of ['light', 'dark'] as const) {
    for (const [fg, bg, min] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(colors[theme][fg], colors[theme][bg])
      if (ratio < min) failures.push(`${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}, needs ${min}`)
    }
  }
  assert.deepEqual(failures, [])
})

test('contrast maths matches known values', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF').toFixed(1), '21.0')
  assert.equal(contrastRatio('#FFFFFF', '#FFFFFF').toFixed(1), '1.0')
  // The audit's example: white on purple-500 fails.
  assert.ok(contrastRatio('#FFFFFF', '#A855F7') < 4.5)
  assert.equal(hexToChannels('#0E1518'), '14 21 24')
})

test('mobile secondary and tertiary text are readable (UX-10)', () => {
  for (const [name, palette] of [['light', lightColors], ['dark', darkColors]] as const) {
    for (const key of ['text', 'textSecondary', 'textTertiary'] as const) {
      for (const bg of ['background', 'surface'] as const) {
        const ratio = contrastRatio(palette[key], palette[bg])
        assert.ok(ratio >= 4.5, `${name} ${key} on ${bg} is ${ratio.toFixed(2)}`)
      }
    }
  }
})
