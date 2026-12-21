#!/usr/bin/env node
// The browser tests that came within a margin (5 s unless --margin says otherwise) of their time limit, from
// Playwright's JSON reports. CI keeps every browser-test shard's report (the `e2e-<flags>-<shard>-durations`
// artifacts), so the list can be made from the last runs:
//
//   gh run download <run-id> --pattern 'e2e-*-durations' --dir <folder>
//   node scripts/regression/near-limit.mjs [--margin <seconds>] <folder or report.json>…
//
// A folder is searched for report.json files. A test that ran in several reports, or was retried, is listed once,
// by its slowest try.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { playwrightTests } from './results.mjs'

/** Each test in the reports whose slowest try took at least its limit less `marginMs`, slowest share of limit first. */
export function nearLimit(reports, { marginMs = 5000 } = {}) {
  const slowest = new Map()
  for (const report of reports) {
    for (const top of report.suites ?? []) {
      for (const { spec, test } of playwrightTests(top)) {
        const limit = test.timeout
        if (!limit) continue // 0 is no limit
        const ms = Math.max(0, ...(test.results ?? []).map((r) => r.duration ?? 0))
        const key = `${spec.file}:${spec.line} [${test.projectName}] ${spec.title}`
        const was = slowest.get(key)
        if (!was || ms > was.ms) slowest.set(key, { file: spec.file, line: spec.line, project: test.projectName, name: spec.title, ms, limit })
      }
    }
  }
  return [...slowest.values()]
    .filter((t) => t.ms >= t.limit - marginMs)
    .sort((a, b) => b.ms / b.limit - a.ms / a.limit)
}

function reportFiles(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path, { recursive: true })
    .filter((name) => name === 'report.json' || name.endsWith('/report.json') || name.endsWith('\\report.json'))
    .map((name) => join(path, name))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  let marginMs = 5000
  const paths = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--margin') marginMs = Number(args[++i]) * 1000
    else paths.push(args[i])
  }
  if (paths.length === 0 || !Number.isFinite(marginMs)) {
    console.error('usage: near-limit.mjs [--margin <seconds>] <folder or report.json>…')
    process.exit(2)
  }
  const files = paths.flatMap(reportFiles)
  const found = nearLimit(files.map((f) => JSON.parse(readFileSync(f, 'utf8'))), { marginMs })
  const s = (ms) => `${(ms / 1000).toFixed(1)} s`
  for (const t of found) console.log(`${s(t.ms)} of ${s(t.limit)}  ${t.file}:${t.line} [${t.project}] ${t.name}`)
  console.log(`${found.length} test(s) within ${marginMs / 1000} s of their limit, from ${files.length} report(s)`)
}
