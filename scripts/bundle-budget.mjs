#!/usr/bin/env node
/**
 * First-load JavaScript per page, compressed, against the budget in
 * docs/audit/PERFORMANCE_AUDIT.md (PERF-04). Run after `next build`:
 *
 *   npm run check:bundle            # core pages must be within budget
 *   npm run check:bundle -- --all   # also list every other page
 *
 * Reads .next/diagnostics/route-bundle-stats.json (written by next build) and gzips each chunk,
 * the way the browser receives it. Exits 1 when a core page is over the limit.
 *
 * The audit's target is 130 KB. It is not met and is not reachable on this stack: React DOM and the
 * Next.js runtime alone are about 120 KB before any of the app (Stage 8 measured 175-188 KB, down
 * from 224-283 KB). The targets it stood for, paint within 2.5 s and layout shift under 0.1 on a
 * slow phone, are met (docs/audit/PERFORMANCE_AUDIT.md). So the limit here is a guard against
 * growth: a core page that passes it has gained weight since Stage 8 and should be looked at.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const TARGET_KB = 130 // the audit's target, reported but not enforced
const BUDGET_KB = 200 // Stage 8 sizes plus room for ordinary growth
// The pages people use most, signed in and signed out.
const CORE = ['/', '/today', '/workouts', '/progress', '/planner/unified', '/chat', '/exercises', '/pricing', '/settings']

const statsFile = path.join(process.cwd(), '.next/diagnostics/route-bundle-stats.json')
if (!fs.existsSync(statsFile)) {
  console.error('No build stats found. Run `next build` first.')
  process.exit(2)
}
const stats = JSON.parse(fs.readFileSync(statsFile, 'utf8'))
const gzCache = new Map()
const gzipKB = (file) => {
  if (!gzCache.has(file)) gzCache.set(file, zlib.gzipSync(fs.readFileSync(path.join(process.cwd(), file))).length / 1024)
  return gzCache.get(file)
}

const rows = stats
  .filter((r) => !r.route.startsWith('/api/'))
  .map((r) => ({ route: r.route, kb: r.firstLoadChunkPaths.filter((f) => f.endsWith('.js')).reduce((sum, f) => sum + gzipKB(f), 0) }))
  .sort((a, b) => b.kb - a.kb)

const showAll = process.argv.includes('--all')
let failed = false
console.log(`First-load JavaScript, gzip (limit ${BUDGET_KB} KB for core pages; audit target ${TARGET_KB} KB)\n`)
for (const row of rows) {
  const core = CORE.includes(row.route)
  if (!core && !showAll) continue
  const over = core && row.kb > BUDGET_KB
  if (over) failed = true
  console.log(`${over ? 'OVER' : '  ok'}  ${row.kb.toFixed(0).padStart(4)} KB  ${row.route}${core ? '' : '  (not budgeted)'}`)
}
const missing = CORE.filter((r) => !rows.some((row) => row.route === r))
if (missing.length) console.log(`\nNot in this build: ${missing.join(', ')}`)
process.exit(failed ? 1 : 0)
