/**
 * `withFeature(flag, test => { … })` for hq's end-to-end specs (adr-0172; live preview spec section 7, *Tests*): before
 * each test in the group the flag is switched on on the test organisation's record, through the *Features* screen's
 * own operation as the e2e administrator, and after it the switch is put back as it was. Everything outside the group
 * runs as the seed left it: as shipped (seed-e2e-users.mjs).
 *
 * The group runs its tests one at a time, since the switch is the organisation's, and holds the flag while each runs, so
 * another file's group of the same flag waits for it (`holdFlag`). Groups nest: a test inside two holds both flags.
 *
 * For a flag at experimental, a failing test is recorded with core's experimental-failure record and marked skipped
 * with a note, so the run passes; `playwright.config.ts` prints the summary when the run ends. From preview on, it
 * fails as any other. Write the group's tests with the `test` the body is given, so that applies to them.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test as base, type TestInfo } from '@playwright/test'
import { stageOf, type FeatureFlag } from '@agenthix/core'
import { recordExperimentalFailure } from '@agenthix/core/testing'
import { adminOperations } from './standInModel'
import { SERVER_URL } from './urls'

type Base = typeof base
type Row = { flag: FeatureFlag; on: boolean }

type Request = Parameters<typeof adminOperations>[0]

async function signedIn(request: Request, flag: FeatureFlag) {
  const call = await adminOperations(request)
  if (!call) throw new Error(`withFeature(${flag}): the e2e administrator could not sign in`)
  return call
}

const isOn = async (call: NonNullable<Awaited<ReturnType<typeof adminOperations>>>, flag: FeatureFlag) =>
  ((await call('get-features', undefined)) as { flags: Row[] }).flags.find(f => f.flag === flag)?.on ?? false

async function switchFeature(request: Request, flag: FeatureFlag, on: boolean): Promise<boolean> {
  const call = await signedIn(request, flag)
  const before = await isOn(call, flag)
  await call('set-feature', { flag, on })
  return before
}

/**
 * The switch is the organisation's, and spec files run in parallel: a group in one file switching a flag off would
 * pull it from under another file's group that needs it on. So each group holds its flag for the length of a test,
 * one file at a time, by a folder made in the machine's temporary folder for this hq (`mkdir` either makes it or fails,
 * never both).
 * A nested group takes its flags outer first, so two never wait on each other. One left by a stopped run is stale
 * after `STALE_MS`.
 */
const LOCKS = path.join(os.tmpdir(), `hq-e2e-flags-${createHash('sha256').update(SERVER_URL).digest('hex').slice(0, 12)}`)
const STALE_MS = 10 * 60_000
const WAIT_MS = 10 * 60_000

async function holdFlag(flag: FeatureFlag, info: TestInfo): Promise<void> {
  mkdirSync(LOCKS, { recursive: true })
  const dir = path.join(LOCKS, flag)
  const timeout = info.timeout
  const start = Date.now()
  // Waiting for another file's test is not this test's time: its timeout is put back after, from when it holds.
  info.setTimeout(0)
  for (;;) {
    try {
      mkdirSync(dir)
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    }
    try {
      if (Date.now() - statSync(dir).mtimeMs > STALE_MS) rmSync(dir, { recursive: true, force: true })
    } catch { /* let go of meanwhile */ }
    if (Date.now() - start > WAIT_MS) throw new Error(`withFeature(${flag}): another test held the flag for ${WAIT_MS / 60_000} minutes`)
    await new Promise(done => setTimeout(done, 200))
  }
  info.setTimeout(timeout === 0 ? 0 : timeout + (Date.now() - start))
}

function letGoOfFlag(flag: FeatureFlag): void {
  rmSync(path.join(LOCKS, flag), { recursive: true, force: true })
}

/** A test whose failure is recorded and turned into a skip: the group's tests of an experimental flag. */
function experimentalTest(flag: FeatureFlag): Base {
  const guarded = (title: string, body: (args: never, info: TestInfo) => Promise<void> | void) =>
    // Playwright reads which fixtures a test needs from its first parameter's pattern, so it is spelt out here.
    base(title, async ({ page, context, request }, info) => {
      try {
        await body({ page, context, request } as never, info)
      } catch (err) {
        // A skipped test keeps no trace: the page as it failed is kept in the test's output folder instead.
        await page.screenshot({ path: info.outputPath('experimental-failure.png'), fullPage: true }).catch(() => undefined)
        const error = err instanceof Error ? err.message : String(err)
        recordExperimentalFailure({ flag, test: [...info.titlePath].join(' > '), error })
        info.skip(true, `Experimental failure (${flag}): ${error.split('\n')[0]}`)
      }
    })
  // The other members (beforeEach, describe, expect…) are Playwright's own; only a test's body is guarded.
  return Object.assign(guarded, base) as unknown as Base
}

export function withFeature(flag: FeatureFlag, body: (test: Base) => void): void {
  base.describe(`with the ${flag} feature on`, () => {
    base.describe.configure({ mode: 'default' })
    let before = false
    let held = false
    base.beforeEach(async ({ request }, info) => {
      await holdFlag(flag, info)
      held = true
      before = await switchFeature(request, flag, true)
    })
    base.afterEach(async ({ request }) => {
      if (!held) return
      try { await switchFeature(request, flag, before) } finally { held = false; letGoOfFlag(flag) }
    })
    body(stageOf(flag) === 'experimental' ? experimentalTest(flag) : base)
  })
}

/**
 * `withFeatureOff(flag, test => { … })`: the group's tests run with the flag switched off, whatever the run's default,
 * and the switch is put back after each. For the tests that check a feature hidden and refused while off: they protect
 * the release, so they always block, and they still hold in the full regression's run with every flag on.
 */
export function withFeatureOff(flag: FeatureFlag, body: (test: Base) => void): void {
  base.describe(`with the ${flag} feature off`, () => {
    base.describe.configure({ mode: 'default' })
    let before = false
    let held = false
    base.beforeEach(async ({ request }, info) => {
      await holdFlag(flag, info)
      held = true
      before = await switchFeature(request, flag, false)
    })
    base.afterEach(async ({ request }) => {
      if (!held) return
      try { await switchFeature(request, flag, before) } finally { held = false; letGoOfFlag(flag) }
    })
    body(base)
  })
}

/**
 * `holdFeature(flag)`, called in a `describe`: for tests that leave a flag as the run set it but whose screens follow
 * it (a screen drawn one way while the flag is on and another while it is off). Each
 * test holds the flag, so no other file's group switches it meanwhile, and the getter says whether it is on for that
 * test. Call it outside any `withFeature` group of the same scope, so its flag is taken first, as every nested hold is.
 */
export function holdFeature(flag: FeatureFlag): () => boolean {
  let on = false
  let held = false
  base.beforeEach(async ({ request }, info) => {
    await holdFlag(flag, info)
    held = true
    on = await isOn(await signedIn(request, flag), flag)
  })
  base.afterEach(() => {
    if (!held) return
    held = false
    letGoOfFlag(flag)
  })
  return () => on
}
