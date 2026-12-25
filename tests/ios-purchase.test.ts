import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

/**
 * PAY-11: the iPhone app sells nothing. Premium is paid with Razorpay, and App Review rejects apps
 * that sell digital features through another payment system or link to one. These checks read the
 * phone app's source, so a new buy button or link that forgets the rule fails here.
 */

const ROOT = path.join(process.cwd(), 'mobile/src')

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'admin' ? [] : sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : []
  })
}

const files = sourceFiles(ROOT).map((file) => ({ file: path.relative(ROOT, file), text: fs.readFileSync(file, 'utf8') }))

test('the rule is one constant, false on iOS', () => {
  const purchase = fs.readFileSync(path.join(ROOT, 'lib/purchase.ts'), 'utf8')
  assert.match(purchase, /export const CAN_BUY_IN_APP = Platform\.OS !== 'ios'/)
})

test('every way to Pricing or Checkout checks the rule', () => {
  const routes = /navigate\(\s*(['"](Pricing|Checkout)['"]|['"]More['"],\s*\{\s*screen:\s*['"](Pricing|Checkout)['"])|route:\s*['"](Pricing|Checkout)['"]/
  const reaching = files.filter(({ text }) => routes.test(text))
  assert.ok(reaching.length >= 4, 'expected the known entry points to be found')
  for (const { file, text } of reaching) {
    // The two screens themselves are wrapped (next test); everything else must name the rule.
    if (/screens\/subscription\/(Pricing|Checkout)Screen\.tsx$/.test(file)) continue
    assert.match(text, /CAN_BUY_IN_APP/, `${file} links to a purchase screen without CAN_BUY_IN_APP`)
  }
})

test('Pricing and Checkout show nothing to buy on iPhone, even from a link', () => {
  for (const [name, title] of [['PricingScreen', 'Pricing'], ['CheckoutScreen', 'Checkout']]) {
    const text = fs.readFileSync(path.join(ROOT, `screens/subscription/${name}.tsx`), 'utf8')
    assert.match(
      text,
      new RegExp(`export default function ${name}\\(\\) \\{\\s*return CAN_BUY_IN_APP \\? <${name}Content /> : <NotSoldInApp title="${title}" />`),
      `${name} must be replaced on iPhone`
    )
  }
})

test('Razorpay is opened only from the guarded Checkout screen', () => {
  const opening = files.filter(({ text }) => /react-native-razorpay|RazorpayCheckout/.test(text)).map(({ file }) => file)
  assert.deepEqual(opening, ['screens/subscription/CheckoutScreen.tsx'])
})

test('the iPhone wording names no price and no website', () => {
  const purchase = fs.readFileSync(path.join(ROOT, 'lib/purchase.ts'), 'utf8')
  const notSold = /NOT_SOLD_IN_APP = '([^']+)'/.exec(purchase)?.[1] ?? ''
  assert.ok(notSold.length > 0)
  assert.doesNotMatch(notSold, /https?:|www\.|\.com|website|₹|\$|price/i)
})
