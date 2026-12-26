import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

// Stage 9 release settings for the phone app, read from its files (MOB-01, MOB-02, MOB-03).
const M = path.join(process.cwd(), 'mobile')
const read = (file: string) => fs.readFileSync(path.join(M, file), 'utf8')
const ID = 'com.guidemecoach.app'

test('the store identity is the same everywhere (MOB-01)', () => {
  const app = JSON.parse(read('app.json')).expo
  assert.equal(app.name, 'GuideMeCoach')
  // guidemecoach:// for links into the app; the package name for Google sign-in's return link.
  assert.deepEqual(app.scheme, ['guidemecoach', ID])
  // EAS builds from the android folder, so the manifest must accept both too.
  const manifest = read('android/app/src/main/AndroidManifest.xml')
  assert.match(manifest, /android:scheme="guidemecoach"/)
  assert.ok(manifest.includes(`android:scheme="${ID}"`))
  assert.equal(app.ios.bundleIdentifier, ID)
  assert.equal(app.android.package, ID)

  // The native projects are checked in, so they decide what the stores see.
  const pbx = read('ios/guidemecoachmobile.xcodeproj/project.pbxproj')
  const ids = [...pbx.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1])
  assert.ok(ids.length >= 2)
  for (const id of ids) assert.equal(id, ID)
  assert.match(read('ios/guidemecoachmobile/Info.plist'), /<key>CFBundleDisplayName<\/key>\s*<string>GuideMeCoach<\/string>/)

  const gradle = read('android/app/build.gradle')
  assert.match(gradle, new RegExp(`namespace '${ID.replace(/\./g, '\\.')}'`))
  assert.match(gradle, new RegExp(`applicationId '${ID.replace(/\./g, '\\.')}'`))
  assert.match(read('android/app/src/main/res/values/strings.xml'), /<string name="app_name">GuideMeCoach<\/string>/)
  for (const kt of ['MainActivity.kt', 'MainApplication.kt']) {
    assert.match(read(`android/app/src/main/java/com/guidemecoach/app/${kt}`), /^package com\.guidemecoach\.app$/m)
  }

  for (const file of ['app.json', 'ios/guidemecoachmobile/Info.plist', 'android/app/build.gradle']) {
    assert.doesNotMatch(read(file), /anonymous/, file)
  }
})

test('store builds leave the admin screens out (MOB-03)', () => {
  const eas = JSON.parse(read('eas.json'))
  assert.equal(eas.build.production.env.EXPO_PUBLIC_INCLUDE_ADMIN, '0')

  const stack = read('src/navigation/AppStack.tsx')
  // Only a type import and the build-time require: a plain import would put them back in the bundle.
  assert.doesNotMatch(stack, /^import (?!type )[^\n]*screens\/admin/m)
  assert.doesNotMatch(stack, /^import (?!type )[^\n]*adminScreens/m)
  assert.match(stack, /process\.env\.EXPO_PUBLIC_INCLUDE_ADMIN !== '0' \? require\('\.\/adminScreens'\)\.ADMIN_SCREENS : \[\]/)

  const listed = [...read('src/navigation/adminScreens.ts').matchAll(/name: '(Admin\w+)'/g)].length
  const files = fs.readdirSync(path.join(M, 'src/screens/admin')).filter((f) => f.endsWith('Screen.tsx')).length
  assert.equal(listed, files, 'every admin screen is registered through adminScreens.ts')

  assert.match(read('src/screens/more/MoreMenuScreen.tsx'), /if \(isAdmin && ADMIN_IN_APP\)/)
})

test('lint ignores the native folders, where the vendored Pods live (MOB-03)', () => {
  const config = JSON.parse(read('.eslintrc.json'))
  assert.ok(config.ignorePatterns.includes('ios/'))
  assert.ok(config.ignorePatterns.includes('android/'))
  assert.match(JSON.parse(read('package.json')).scripts.lint, /ESLINT_USE_FLAT_CONFIG=false/)
})

test('wearables are hidden on the phone (MOB-02)', () => {
  assert.match(read('src/lib/features.ts'), /export const WEARABLES_ENABLED = false;/)
  const screen = read('src/screens/wearables/WearablesScreen.tsx')
  assert.match(screen, /return WEARABLES_ENABLED \? <WearablesScreenContent \/> : <WearablesUnavailable \/>/)
  const menu = read('src/screens/more/MoreMenuScreen.tsx')
  assert.match(menu, /WEARABLES_ENABLED \? \[\{ title: 'Wearables'/)
  // The example settings must not switch them back on.
  assert.match(fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8'), /^ENABLE_WEARABLES="false"$/m)
})
