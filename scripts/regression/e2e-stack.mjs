#!/usr/bin/env node
// One run of hq's browser tests on a stack of its own (stack.mjs): boots it, seeds it for its flag setting, runs the
// suite, reruns each failed test alone once (with its whole file when the file's tests run in order), then stops the
// stack and drops its databases, so nothing is left with a flag switched on and two runs can overlap. `--flags preview`
// is the Preview pass: every flag at preview switched on.
//
//   node scripts/regression/e2e-stack.mjs --flags shipped|preview --out <folder> [--workers N] [--shard I/N] [--spec <file>[:line]]…
//
// --shard runs the I-th of N parts of the suite (Playwright's own split), as CI runs it over N machines, each with its
// own stack; the reruns of failures are the shard's own. --spec (repeatable) runs only those files of hq/e2e, so work
// on one screen runs its specs on a stack of its own, beside the development servers.
//
// Writes <folder>/result.json: { counts, failures, reruns, seeded } (counts and failures as results.mjs reads them),
// the Playwright report, every log and the stack's own logs. Exits 0 only when every test passed.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fromPlaywright, playwrightRerunVerdict } from './results.mjs'
import { ROOT, startStack, stopStack } from './stack.mjs'

const HQ = join(ROOT, 'hq')
const SEEDS = ['seed-e2e-users.mjs', 'seed-e2e-data.mjs', 'seed-e2e-knowledge.mjs', 'seed-e2e-files.mjs']

/** The `E2E_…=value` lines a seed prints (some with `export ` before them), as variables for the suite. */
export function seededVariables(output) {
  const vars = {}
  for (const raw of output.split('\n')) {
    const m = /^(?:export\s+)?(E2E_[A-Z0-9_]+)=(.*)$/.exec(raw.trim())
    if (m) vars[m[1]] = m[2].trim()
  }
  return vars
}

function run(command, args, { cwd, env, log }) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const write = (chunk) => { output += chunk; if (log) writeFileSync(log, chunk, { flag: 'a' }) }
    child.stdout.on('data', write)
    child.stderr.on('data', write)
    child.on('error', (err) => write(`${err.message}\n`))
    child.on('close', (code) => done({ code: code ?? 1, output }))
  })
}

async function seed(stack, flags, env, out) {
  const seedEnv = {
    ...env, DATABASE_URL: stack.urls.hq, SITE_DATABASE_URL: stack.urls.site, SITE_ROOT: stack.siteRoot,
    E2E_SERVER_URL: stack.serverUrl, ...(flags === 'preview' ? { TEST_PREVIEW_FEATURES: '1' } : {}),
  }
  const vars = {}
  for (const file of SEEDS) {
    const r = await run('node', [join('e2e', 'fixtures', file)], { cwd: HQ, env: seedEnv, log: join(out, 'seed.log') })
    if (r.code !== 0) throw new Error(`${file} failed (exit ${r.code}); see ${join(out, 'seed.log')}`)
    Object.assign(vars, seededVariables(r.output))
  }
  return vars
}

export function playwrightArgs(targets, { json, output, workers, shard }) {
  if (shard && !/^[1-9]\d*\/[1-9]\d*$/.test(shard)) throw new Error(`--shard is I/N, such as 1/4 (got "${shard}")`)
  return {
    args: ['playwright', 'test', ...targets, '--reporter=list,json', `--output=${output}`, ...(workers ? [`--workers=${workers}`] : []),
      ...(shard ? [`--shard=${shard}`] : [])],
    jsonEnv: { PLAYWRIGHT_JSON_OUTPUT_NAME: json },
  }
}

const readRaw = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}
const readReport = (path) => {
  const raw = readRaw(path)
  return raw && fromPlaywright(raw)
}

/** Whether a spec file's tests run in order, each building on the one before (`test.describe.configure({ mode: 'serial' })`). */
export function runsInOrder(source) {
  return /\.describe\.configure\(\s*\{[^}]*mode:\s*['"]serial['"]/.test(source)
}

/**
 * How the failed tests run again, once each: alone (`file:line`, in its project), or, when its file's tests run in
 * order, with its whole file, since alone it would miss what the tests before it made. One run serves every failure of
 * the same target and project.
 */
export function rerunGroups(failures, inOrder) {
  const groups = new Map()
  for (const failure of failures) {
    const whole = inOrder(failure.file)
    const target = whole ? `e2e/${failure.file}` : `e2e/${failure.file}:${failure.line}`
    const key = `${target} ${failure.project}`
    if (!groups.has(key)) groups.set(key, { target, project: failure.project, scope: whole ? 'with its file' : 'alone', failures: [] })
    groups.get(key).failures.push(failure)
  }
  return [...groups.values()]
}

const fileRunsInOrder = (file) => {
  const path = join(HQ, 'e2e', file)
  return existsSync(path) && runsInOrder(readFileSync(path, 'utf8'))
}

/** The spec files `--spec` names, as paths from hq: a file of hq/e2e, optionally with a line. */
export function specTargets(argv) {
  const targets = []
  argv.forEach((arg, i) => {
    if (arg !== '--spec') return
    const given = String(argv[i + 1] ?? '').replace(/^e2e\//, '')
    if (!/^[\w-]+(\/[\w-]+)*\.spec\.ts(:\d+)?$/.test(given)) throw new Error(`--spec is a spec file of hq/e2e, such as panelSlot.spec.ts:156 (got "${argv[i + 1]}")`)
    targets.push(`e2e/${given}`)
  })
  return targets
}

async function main(argv) {
  const opt = (name, fallback) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback }
  const flags = opt('--flags', 'shipped')
  if (!['shipped', 'preview'].includes(flags)) throw new Error('--flags is shipped or preview')
  const out = resolve(opt('--out', join(ROOT, 'e2e-run')))
  const workers = opt('--workers', process.env.E2E_WORKERS)
  const shard = opt('--shard')
  const specs = specTargets(argv)
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })

  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('E2E_') || key === 'TEST_PREVIEW_FEATURES' || key === 'DEV_FEATURES') delete env[key]
  const result = { flags, counts: null, failures: [], reruns: [], seeded: [] }
  let stack = null
  let ok = false
  // Stopped from outside (the runner, Ctrl-C): the stack's processes are in groups of their own, so stop them here.
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, async () => {
      if (stack) await stopStack(stack)
      process.exit(1)
    })
  }
  try {
    stack = await startStack({ dir: join(out, 'stack'), env, onStart: (s) => { stack = s } })
    const vars = await seed(stack, flags, env, out)
    result.seeded = Object.keys(vars).sort()
    const suiteEnv = {
      ...env, ...vars, E2E_CLIENT_URL: stack.clientUrl, E2E_SERVER_URL: stack.serverUrl, E2E_REQUIRE_SEEDED: '1',
      DATABASE_URL: stack.urls.hq, SITE_DATABASE_URL: stack.urls.site, SITE_ROOT: stack.siteRoot,
      // The stack's hq storage, where a spec that makes a record present writes its files (conversationRecords.ts).
      HQ_STORAGE_ROOT: stack.hqStorage,
      // The seed reads it; a spec of a path that a flag at preview retires may read it to stand aside.
      ...(flags === 'preview' ? { TEST_PREVIEW_FEATURES: '1' } : {}),
      DEVELOPMENT_FAILURES_DIR: join(out, 'development-failures'),
    }
    const json = join(out, 'report.json')
    const main = playwrightArgs([...specs, '--project', 'chromium', '--project', 'not-secure'], { json, output: join(out, 'test-results'), workers, shard })
    const suite = await run('npx', main.args, { cwd: HQ, env: { ...suiteEnv, ...main.jsonEnv }, log: join(out, 'playwright.log') })
    const report = readReport(json)
    result.counts = report && { passed: report.passed, failed: report.failed, skipped: report.skipped, flaky: report.flaky }
    result.failures = report?.failures ?? []
    // Once, without Playwright's retry: a test that passes only on its second try did not pass.
    for (const [i, group] of rerunGroups(result.failures, fileRunsInOrder).entries()) {
      const rerunJson = join(out, `rerun-${i + 1}.json`)
      const again = playwrightArgs([group.target, '--project', group.project, '--retries=0'], {
        json: rerunJson, output: join(out, `rerun-${i + 1}-results`), workers: 1,
      })
      const r = await run('npx', again.args, { cwd: HQ, env: { ...suiteEnv, ...again.jsonEnv }, log: join(out, `rerun-${i + 1}.log`) })
      const report = readRaw(rerunJson)
      for (const failure of group.failures) result.reruns.push({ failure, verdict: playwrightRerunVerdict(report, failure, r.code, group.scope) })
    }
    ok = suite.code === 0 && report !== null && report.failed === 0
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err)
    console.error(`[e2e-stack] ${result.error}`)
  } finally {
    if (stack) await stopStack(stack)
    writeFileSync(join(out, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
  }
  return ok
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit((await main(process.argv.slice(2))) ? 0 : 1)
}
