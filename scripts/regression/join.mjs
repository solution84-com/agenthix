#!/usr/bin/env node
// One result for a full regression made as several runs, one group each:
//   node scripts/regression/join.mjs [--upgrade-test] <logs> [<logs> ...]
// Each <logs> is a run's --logs folder, in any order. It passes only when every step of the full plan ran and
// passed, on the files as they are now: a group left out, a run that was stopped or never finished, a step that did not
// run, a suite that ran no test, or files changed during or between the runs fails it. A step in several folders counts
// as in the last one that ran, and the result says which passed only when run again. When the images were built again, the
// steps that test them must have run again too.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { worktreeTree } from '../images/keys.mjs'
import { previewFlagsIn } from '../preview-flags.mjs'
import { readChanges } from './changes.mjs'
import { summaryLine } from './results.mjs'
import { ROOT } from './stack.mjs'
import { fullSelection, planSteps } from './steps.mjs'

/** The steps that test the images the `images` step builds. */
const TESTS_IMAGES = ['install-test', 'upgrade-test', 'host-container', 'site-container']

/**
 * `runs`: [{ logs, summary (a run's summary.json, or null) }]; `planned`: the full plan's step ids; `tree`: the files as
 * they are now (worktreeTree). { ok, lines }
 */
export function joinRuns(runs, planned, tree) {
  const lines = []
  const problems = []
  const steps = new Map()
  const began = ({ summary }) => summary?.steps?.[0]?.startedAt ?? 0
  runs = [...runs].sort((a, b) => began(a) - began(b))
  if (new Set(runs.map((r) => r.logs)).size < runs.length) problems.push('a folder is named twice')
  for (const [run, { logs, summary }] of runs.entries()) {
    if (!Array.isArray(summary?.steps)) {
      problems.push(`${logs} has no finished run's record`)
      continue
    }
    if (!summary.full) problems.push(`${logs} is not from a full run`)
    if (summary.stopped) problems.push(`${logs} was stopped: ${summary.stopped}`)
    if (summary.filesChanged !== false) problems.push(`files changed while ${logs} ran`)
    if (summary.tree !== tree) problems.push(`${logs} is not on the files as they are now`)
    for (const s of summary.steps) steps.set(s.id, [...(steps.get(s.id) ?? []), { ...s, run }])
  }
  const imagesBuilt = steps.get('images')?.at(-1).run ?? 0
  let failed = 0
  let again = 0
  for (const id of new Set([...planned, ...steps.keys()])) {
    const all = steps.get(id)
    if (!all) {
      problems.push(`${id} did not run`)
      continue
    }
    const last = all.at(-1)
    const earlier = all.slice(0, -1).filter((s) => !s.ok).length
    if (last.counts?.passed === 0) problems.push(`${id} ran no test`)
    if (TESTS_IMAGES.includes(id) && last.run < imagesBuilt) problems.push(`${id} ran before the images were built again`)
    if (last.ok && earlier) again++
    lines.push(`${summaryLine(last)}${earlier ? `  (failed in ${earlier} earlier run${earlier > 1 ? 's' : ''})` : ''}`)
    if (!last.ok) failed++
  }
  const ok = failed === 0 && problems.length === 0
  lines.push(...problems.map((p) => `PROBLEM  ${p}`), `${ok ? 'PASS' : 'FAIL'}  regression, ${runs.length} runs joined  ${failed} of ${steps.size} steps failed, ${planned.length} planned${again ? `, ${again} passed only when run again` : ''}; files ${tree}`)
  return { ok, lines }
}

function readRun(logs) {
  try {
    return { logs, summary: JSON.parse(readFileSync(join(logs, 'summary.json'), 'utf8')) }
  } catch {
    return { logs, summary: null }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const folders = args.filter((a) => !a.startsWith('--'))
  const unknown = args.find((a) => a.startsWith('--') && a !== '--upgrade-test')
  if (unknown || folders.length === 0) {
    console.error('usage: node scripts/regression/join.mjs [--upgrade-test] <logs> [<logs> ...]')
    process.exit(2)
  }
  const changes = readChanges({ root: ROOT, base: 'main', asked: args.includes('--upgrade-test') })
  const planned = planSteps(fullSelection({ changes, previewPass: previewFlagsIn().length > 0 }), { logs: '' }).map((s) => s.id)
  const { ok, lines } = joinRuns(folders.map((f) => readRun(resolve(f))), planned, worktreeTree(ROOT))
  for (const line of lines) console.log(line)
  process.exit(ok ? 0 : 1)
}
