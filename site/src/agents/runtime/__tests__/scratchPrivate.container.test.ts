/**
 * A run's scratch folder is private to the run (storage spec section 8 and security rule 2), in a real container as
 * `buildContainerRunCommand` starts one: two runs of one runner in one place, in two conversations, each a command
 * through the launcher with its conversation's process tag as its harness gives it, can each list, read and write its
 * own working folder and cannot list, read or write the other's, nor list the scratch root. A command left going by
 * an earlier run of a conversation cannot reach the next run's folder, which the site makes afresh. The harness's own
 * file tools are kept to the run's folder by the gate (harnessScratchPaths.test.ts).
 *
 * Landlock does not restrict looking a path up, so `test -e` and `stat` are never what is asserted: listing, reading
 * and writing are.
 *
 * Run with `npm run test:container` from site/ (vitest.container.config.ts), after rebuilding the agent image, which
 * compiles the launcher in. Needs Docker and the agent image (AGENT_IMAGE, `agenthix-agent:latest` by default), and
 * is skipped when either is missing. One container (AGENT_SCRATCH_TEST_CONTAINER) with no network, removed at the
 * end. Calls no model.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prepareHarnessHome } from '../boundaryClaudeHome'
import { prepareRunStaging } from '../runStaging'
import { prepareOpenCodeConfigMounts } from '../openCodeConfigMounts'
import { buildContainerRunCommand } from '../containerRunArgs'
import { prepareBoundaryFolders } from '../boundaryFolders'
import { resolveBoundaryMount } from '../locationResolver'
import { getSiteRoot } from '../../agentDiskPaths'
import type { AgentMounts, ContainerKey } from '../containerTypes'
import { COMMAND_LAUNCHER_PATH } from '../agentImage'
import { CONVERSATION_PROCESS_TAG } from '../conversationProcesses'
import { placeContainerDir } from '../../../server/storage/paths'
import {
  forgetRunScratch, prepareRunScratch, registerRunScratch, runScratchFor, RUN_SCRATCH_CONTAINER_DIR,
} from '../../../server/artefacts/runScratch'

const IMAGE = process.env.AGENT_IMAGE ?? 'agenthix-agent:latest'
const NAME = process.env.AGENT_SCRATCH_TEST_CONTAINER ?? 'agenthix-scratch-test'
const available = spawnSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }).status === 0

// One person's runner in one project: both conversations' runs share this container.
const KEY: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } }
const A = { session: 'conv-a', run: 'run-a1' }
const B = { session: 'conv-b', run: 'run-b1' }
const folderOf = (r: { session: string; run: string }) => `${RUN_SCRATCH_CONTAINER_DIR}/${r.session}/${r.run}`

type Result = { status: number | null; stdout: string; stderr: string }

/** A command of conversation `session`, as its harness runs one: through the launcher, with the process tag set. */
function command(session: string | null, script: string): Result {
  const env = session === null ? [] : ['-e', `${CONVERSATION_PROCESS_TAG}=${session}`]
  return spawnSync('docker', ['exec', '-u', 'appuser', ...env, NAME, COMMAND_LAUNCHER_PATH, 'sh', '-c', script], { encoding: 'utf8', timeout: 30_000 })
}

/** As the site, which runs as uid 1001: this test runs as another user, so it opens the folders it made to everyone. */
async function startRun(r: { session: string; run: string }): Promise<void> {
  await registerRunScratch(r.run, r.session, KEY)
  const conversation = path.join(runScratchFor(KEY), r.session)
  await fs.mkdir(path.join(conversation, r.run, 'artefact'), { recursive: true })
  await fs.writeFile(path.join(conversation, r.run, 'artefact', 'index.html'), `${r.run} draft\n`)
  for (const d of [conversation, path.join(conversation, r.run), path.join(conversation, r.run, 'artefact')]) await fs.chmod(d, 0o777)
  await fs.chmod(path.join(conversation, r.run, 'artefact', 'index.html'), 0o666)
}

let root: string

describe.skipIf(!available)("a run's scratch folder is private to the run", () => {
  beforeAll(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'scratch-private-')))
    process.env.SITE_ROOT = root
    process.env.AGENT_IMAGE = IMAGE
    process.env.AGENT_CONTAINER_ISOLATION = 'true'
    forgetRunScratch()
    await fs.mkdir(path.join(placeContainerDir('project', 'p1'), 'files'), { recursive: true })
    await prepareHarnessHome(KEY)
    await prepareRunStaging(KEY)
    await prepareRunScratch(KEY)
    // Open to everyone, so only the launcher's rules, never the folders' modes, keep a command out.
    await fs.chmod(runScratchFor(KEY), 0o777)
    await prepareOpenCodeConfigMounts(KEY)
    for (const d of [root, path.join(root, 'projects'), path.join(root, 'projects', 'p1'), placeContainerDir('project', 'p1'), path.join(placeContainerDir('project', 'p1'), 'files')]) await fs.chmod(d, 0o777)
    await startRun(A)
    await startRun(B)

    const boundary = resolveBoundaryMount({ ownerType: 'project', ownerId: 'p1' }, getSiteRoot())
    const mounts: AgentMounts = { boundary, folders: [], locationMode: 'rw', readOnly: [] }
    await prepareBoundaryFolders(mounts)
    spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' })
    const { args } = buildContainerRunCommand(KEY, { handle: 'a', runtime: 'opencode', sessionId: A.session, credential: null }, NAME, mounts, 'none')
    const run = spawnSync('docker', args, { encoding: 'utf8' })
    if (run.status !== 0) throw new Error(`docker run failed: ${run.stderr}`)
  }, 120_000)

  afterAll(async () => {
    spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' })
    forgetRunScratch()
    delete process.env.SITE_ROOT
    delete process.env.AGENT_CONTAINER_ISOLATION
    if (root) await fs.rm(root, { recursive: true, force: true })
  })

  it.each([[A, B], [B, A]])('a run lists, reads and writes its own folder (%o) @SC-2271', (own) => {
    const mine = folderOf(own)
    expect(command(own.session, `ls ${mine}/artefact`).stdout.trim()).toBe('index.html')
    expect(command(own.session, `cat ${mine}/artefact/index.html`).stdout).toBe(`${own.run} draft\n`)
    expect(command(own.session, `echo edited > ${mine}/artefact/index.html && mkdir ${mine}/artefact/images && echo png > ${mine}/artefact/images/a.png`).status).toBe(0)
    expect(command(own.session, `cat ${mine}/artefact/index.html`).stdout).toBe('edited\n')
  })

  it.each([[A, B], [B, A]])("and cannot list, read or write another conversation's run's folder (%o, %o)", (own, other) => {
    const theirs = folderOf(other)
    for (const script of [
      `ls ${RUN_SCRATCH_CONTAINER_DIR}/${other.session}`,
      `ls ${theirs}/artefact`,
      `cat ${theirs}/artefact/index.html`,
      `echo planted > ${theirs}/artefact/planted.txt`,
      `echo planted > ${theirs}/artefact/index.html`,
      `mkdir ${theirs}/artefact/x`,
      `rmdir ${theirs}`,
    ]) {
      const r = command(own.session, script)
      expect(r.status, script).not.toBe(0)
    }
  })

  it('cannot list the scratch root, nor make, move or replace a conversation folder in it', () => {
    for (const script of [
      `ls ${RUN_SCRATCH_CONTAINER_DIR}`,
      `mkdir ${RUN_SCRATCH_CONTAINER_DIR}/conv-c`,
      `mv ${RUN_SCRATCH_CONTAINER_DIR}/${B.session} ${RUN_SCRATCH_CONTAINER_DIR}/moved`,
      `ln -s ${RUN_SCRATCH_CONTAINER_DIR}/${B.session} ${RUN_SCRATCH_CONTAINER_DIR}/conv-c`,
      `rmdir ${RUN_SCRATCH_CONTAINER_DIR}/${A.session}`,
    ]) {
      expect(command(A.session, script).status, script).not.toBe(0)
    }
  })

  it('gives a command with no process tag, or one that is not one plain name, nothing of the scratch folders', () => {
    for (const session of [null, `../${B.session}`, `${A.session}/../${B.session}`, '.']) {
      expect(command(session, `cat ${folderOf(A)}/artefact/index.html`).status, String(session)).not.toBe(0)
      expect(command(session, `cat ${folderOf(B)}/artefact/index.html`).status, String(session)).not.toBe(0)
    }
  })

  it('a command cannot widen its reach by setting the tag itself and starting the launcher again', () => {
    const r = command(A.session, `${CONVERSATION_PROCESS_TAG}=${B.session} ${COMMAND_LAUNCHER_PATH} cat ${folderOf(B)}/artefact/index.html`)
    expect(r.status).not.toBe(0)
    expect(r.stdout).not.toContain('draft')
  })

  it("a command an earlier run of the conversation left going cannot reach the next run's folder", async () => {
    const next = { session: A.session, run: 'run-a2' }
    const inContainer = (...args: string[]) => spawnSync('docker', ['exec', '-u', 'appuser', NAME, ...args], { encoding: 'utf8' })
    // Left going by run-a1: once its rules hold (it says so), it waits for run-a2's folder, then tries to read it.
    spawnSync('docker', [
      'exec', '-d', '-u', 'appuser', '-e', `${CONVERSATION_PROCESS_TAG}=${A.session}`, NAME, COMMAND_LAUNCHER_PATH, 'sh', '-c',
      `touch /tmp/leftover-ready; while [ ! -f /tmp/next-started ]; do sleep 0.2; done; cat ${folderOf(next)}/artefact/index.html > /tmp/leak 2>/dev/null; echo $? > /tmp/leak-status`,
    ], { encoding: 'utf8' })
    let ready = false
    for (let i = 0; i < 50 && !ready; i++) {
      await new Promise(resolve => setTimeout(resolve, 200))
      ready = inContainer('test', '-f', '/tmp/leftover-ready').status === 0
    }
    expect(ready).toBe(true)
    // The site starts run-a2: the conversation's folder is made afresh.
    await startRun(next)
    expect(command(A.session, `cat ${folderOf(next)}/artefact/index.html`).stdout).toBe('run-a2 draft\n')
    expect(inContainer('touch', '/tmp/next-started').status).toBe(0)
    let status = ''
    for (let i = 0; i < 50 && !status; i++) {
      await new Promise(resolve => setTimeout(resolve, 200))
      status = inContainer('cat', '/tmp/leak-status').stdout.trim()
    }
    expect(status).not.toBe('')
    expect(status).not.toBe('0')
    expect(inContainer('cat', '/tmp/leak').stdout).not.toContain('draft')
  }, 60_000)
})
