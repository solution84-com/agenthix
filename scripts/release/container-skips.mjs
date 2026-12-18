#!/usr/bin/env node
// Fails when a container suite skipped a test it should have run, from the suite's vitest JSON report:
//   node scripts/release/container-skips.mjs <report.json> [...]
// The container suites skip a test, silently, when an image it needs is missing, so a passing run can have proved
// nothing. Release's container stage runs them with every image given, and this turns any skip into a failure, but one:
// a test in a `describe.skipIf(!process.env.HOST_E2E)` block, which the host suite skips by design. Those are found
// in the test file's own source, so a new block of them needs nothing listed here. A report that ran no test fails too.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAN = new Set(['passed', 'failed'])
const HOST_E2E_BLOCK = /describe\.skipIf\(\s*!process\.env\.HOST_E2E\s*\)\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g

/** The titles of a test file's blocks that run only with HOST_E2E set. */
export function hostE2eBlocks(source) {
  return new Set([...source.matchAll(HOST_E2E_BLOCK)].map(m => m[2].replace(/\\(.)/g, '$1')))
}

/**
 * Each test the report skipped that it should have run, as a line naming its file and test, and the counts.
 * `readSource(file)` gives a test file's text ('' when it cannot be read: then none of its skips is allowed).
 */
export function unexpectedSkips(report, readSource, root = process.cwd()) {
  const problems = []
  const counts = { passed: 0, failed: 0, skipped: 0, allowed: 0 }
  for (const file of report.testResults ?? []) {
    let allowed = null
    for (const t of file.assertionResults ?? []) {
      if (RAN.has(t.status)) { counts[t.status] += 1; continue }
      counts.skipped += 1
      allowed ??= hostE2eBlocks(readSource(file.name))
      if (allowed.has(t.ancestorTitles?.[0])) { counts.allowed += 1; continue }
      problems.push(`${path.relative(root, file.name)} › ${t.fullName} (${t.status})`)
    }
  }
  if (counts.passed + counts.failed === 0) problems.push('No test ran.')
  return { problems, counts }
}

function main() {
  const files = process.argv.slice(2)
  if (files.length === 0) { console.error('Name at least one vitest JSON report.'); process.exit(2) }
  const read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }
  let failed = false
  for (const f of files) {
    let report
    try { report = JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) {
      console.error(`::error::${f}: no readable report (${e.message}). The suite did not finish.`)
      failed = true
      continue
    }
    const { problems, counts } = unexpectedSkips(report, read)
    console.log(`${f}: ${counts.passed} passed, ${counts.failed} failed, ${counts.skipped} skipped (${counts.allowed} of them HOST_E2E's, by design).`)
    if (problems.length === 0) continue
    failed = true
    console.error(`::error::${f}: ${problems.length} test(s) skipped that this stage must run. An image a test needs is missing, or the test is skipped for another reason:`)
    for (const p of problems) console.error(`  ${p}`)
  }
  process.exit(failed ? 1 : 0)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
