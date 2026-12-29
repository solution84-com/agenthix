#!/usr/bin/env node
// Proves that each isolation test can fail: runs each file once for every guard it names, with that guard left out,
// and requires that every test carrying the guard fails and every other test of the file still passes.
//   node prove.mjs [<file prefix> …]      i1 i6 …; none: every file
// The cluster must be up. Each file cleans up after itself, so it can be stopped and run again.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const here = import.meta.dirname
const asked = process.argv.slice(2)
const files = fs.readdirSync(here).filter(f => f.endsWith('.test.ts') && (!asked.length || asked.some(a => f.startsWith(`${a}-`) || f.startsWith(`${a}.`)))).sort()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-prove-'))
let failed = false

for (const file of files) {
  const guards = [...new Set([...fs.readFileSync(path.join(here, file), 'utf8').matchAll(/refuses\('([a-z-]+)'/g)].map(m => m[1]))]
  for (const guard of guards) {
    const report = path.join(out, `${file}-${guard}.json`)
    spawnSync('npx', ['vitest', 'run', file, '--reporter=json', `--outputFile=${report}`], {
      cwd: here, env: { ...process.env, CLUSTER_WITHOUT: guard }, stdio: ['ignore', 'ignore', 'inherit'],
    })
    const tests = fs.existsSync(report) ? JSON.parse(fs.readFileSync(report, 'utf8')).testResults.flatMap(r => r.assertionResults) : []
    const ran = tests.filter(t => t.status === 'passed' || t.status === 'failed')
    const its = ran.filter(t => t.title.endsWith(`[${guard}]`))
    const held = its.filter(t => t.status === 'passed')
    const broken = ran.filter(t => !its.includes(t) && t.status === 'failed')
    const ok = its.length > 0 && !held.length && !broken.length
    failed ||= !ok
    console.log(`${ok ? 'proved' : 'NOT PROVED'}  ${file} without ${guard}: ${its.length - held.length} of ${its.length} of its tests fail, ${ran.length - its.length - broken.length} of ${ran.length - its.length} others pass`)
    for (const t of held) console.log(`    still passes: ${t.title}`)
    for (const t of broken) console.log(`    fails, and should not: ${t.title}: ${t.failureMessages[0]?.split('\n')[0]}`)
  }
}
console.log(`Reports: ${out}`)
process.exit(failed || !files.length ? 1 : 0)
