/**
 * A run's scratch folder is private to the run (storage spec section 8 and security rule 2), for the harness's own
 * file tools: the gate refuses every path under the runner's scratch root but the run's own folder, which every file
 * tool may use, as written and as resolved, in both harnesses' policies. Commands are kept to it by the launcher
 * (scratchPrivate.container.test.ts).
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkHarnessPaths, containerHarnessPathPolicy, hostHarnessPathPolicy, type RealPathResolver } from '../harnessPathRule'
import { claudeHarnessPathPolicy } from '../sdkToolGate'
import { openCodeHarnessPathPolicy } from '../opencode/openCodeGate'
import {
  forgetRunScratch, RUN_SCRATCH_CONTAINER_DIR, registerRunScratch, runScratchFor, withRunScratch,
} from '../../../server/artefacts/runScratch'
import type { ContainerKey } from '../containerTypes'
import type { RunContext } from '../types'

const KEY: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } }
const identity: RealPathResolver = async p => p
const OWN = `${RUN_SCRATCH_CONTAINER_DIR}/s1/run1`
const OTHER_RUN = `${RUN_SCRATCH_CONTAINER_DIR}/s2/run2`

let root: string
const saved = { root: process.env.SITE_ROOT, isolation: process.env.AGENT_CONTAINER_ISOLATION }
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'scratch-gate-')))
  process.env.SITE_ROOT = root
  process.env.AGENT_CONTAINER_ISOLATION = 'true'
  forgetRunScratch()
})
afterEach(async () => {
  forgetRunScratch()
  for (const [k, v] of [['SITE_ROOT', saved.root], ['AGENT_CONTAINER_ISOLATION', saved.isolation]] as const) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  await fs.rm(root, { recursive: true, force: true })
})

const containerPolicy = (resolve: RealPathResolver = identity) =>
  withRunScratch(containerHarnessPathPolicy('c1', '/projects/p1/files', [], resolve), 'run1', 's1', true)
const allowed = async (tool: string, p: string, resolve?: RealPathResolver) =>
  (await checkHarnessPaths(containerPolicy(resolve), tool, [p])) === null

describe("the harness's file tools and the runner's scratch folders", () => {
  it.each(['read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files'])("let %s use the run's own folder", async (tool) => {
    await registerRunScratch('run1', 's1', KEY)
    expect(await allowed(tool, `${OWN}/artefact/index.html`)).toBe(true)
    expect(await allowed(tool, OWN)).toBe(true)
  })

  it.each(['read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files'])(
    "refuse %s another run's folder, another conversation's, and the root that lists them",
    async (tool) => {
      await registerRunScratch('run1', 's1', KEY)
      for (const p of [`${OTHER_RUN}/artefact/index.html`, `${RUN_SCRATCH_CONTAINER_DIR}/s1/run0/a/index.html`,
        `${RUN_SCRATCH_CONTAINER_DIR}/s1`, RUN_SCRATCH_CONTAINER_DIR, `${OWN}/../run0/a`]) {
        expect(await allowed(tool, p), p).toBe(false)
      }
    },
  )

  it('refuse a search of a folder that holds the scratch root', async () => {
    await registerRunScratch('run1', 's1', KEY)
    expect(await allowed('glob_files', '/run')).toBe(false)
    expect(await allowed('grep_files', '/run/*')).toBe(false)
  })

  it("refuse a path in the run's own folder whose real path leads to another run's", async () => {
    await registerRunScratch('run1', 's1', KEY)
    const resolve: RealPathResolver = async p => (p === `${OWN}/link` ? `${OTHER_RUN}/artefact` : p)
    expect(await allowed('read_file', `${OWN}/link`, resolve)).toBe(false)
    expect(await allowed('write_file', `${OWN}/link`, resolve)).toBe(false)
  })

  it('refuse the whole scratch root in a container to a run that has no scratch folder', async () => {
    // Not registered: a run whose role only reads, or one launched elsewhere.
    expect(await allowed('read_file', `${OWN}/artefact/index.html`)).toBe(false)
    expect(await allowed('read_file', OTHER_RUN)).toBe(false)
    // And without withRunScratch at all: the container's protected roots name it.
    expect(await checkHarnessPaths(containerHarnessPathPolicy('c1', '/projects/p1/files', [], identity), 'read_file', [OTHER_RUN])).not.toBeNull()
  })

  it("give a run whose role only reads no scratch folder to use", async () => {
    await registerRunScratch('run1', 's1', { ...KEY, mode: 'ro' })
    expect(await allowed('read_file', `${OWN}/artefact/index.html`)).toBe(false)
  })

  it("keep a run on this machine to its own folder of the runner's root", async () => {
    process.env.AGENT_CONTAINER_ISOLATION = 'false'
    await registerRunScratch('run1', 's1', KEY)
    const host = withRunScratch(hostHarnessPathPolicy('/work', ['/home-x'], [], identity), 'run1', 's1', false)
    const scratch = runScratchFor(KEY)
    expect(await checkHarnessPaths(host, 'write_file', [path.join(scratch, 's1', 'run1', 'a', 'index.html')])).toBeNull()
    expect(await checkHarnessPaths(host, 'read_file', [path.join(scratch, 's2', 'run2', 'a', 'index.html')])).not.toBeNull()
    expect(await checkHarnessPaths(host, 'read_file', [path.join(scratch, 's1', 'run0')])).not.toBeNull()
  })
})

describe("both harnesses' gates apply the rule", () => {
  const context = (over: Partial<RunContext> = {}) => ({
    runId: 'run1',
    sessionId: 's1',
    cwd: '/projects/p1/files',
    containerName: 'c1',
    claudeHome: { serverDir: '/site/homes/x/.claude', visibleDir: '/home/appuser/.claude' },
    ...over,
  }) as RunContext

  it.each([
    ['Claude', (c: RunContext) => claudeHarnessPathPolicy(c, { resolveRealPath: identity })],
    ['OpenCode', (c: RunContext) => openCodeHarnessPathPolicy(c, { resolveRealPath: identity })],
  ] as const)("%s: the run's own folder for writing, and no other run's", async (_name, policyOf) => {
    await registerRunScratch('run1', 's1', KEY)
    const policy = policyOf(context())
    expect(await checkHarnessPaths(policy, 'write_file', [`${OWN}/a/index.html`])).toBeNull()
    expect(await checkHarnessPaths(policy, 'read_file', [`${OTHER_RUN}/a/index.html`])).not.toBeNull()
    // The next turn of another conversation in the same container is given its own folder, not this one.
    await registerRunScratch('run2', 's2', KEY)
    const next = policyOf(context({ runId: 'run2', sessionId: 's2' }))
    expect(await checkHarnessPaths(next, 'read_file', [`${OWN}/a/index.html`])).not.toBeNull()
    expect(await checkHarnessPaths(next, 'write_file', [`${OTHER_RUN}/a/index.html`])).toBeNull()
  })
})
