/**
 * A workspace's file at a commit, read through the commit helper in its real container (the agent image, no network,
 * a read-only root): a small file and a large one come out whole, the output folder is writable from inside, the
 * buffer limit on the first bytes does not fail a large file, the helper's size limit refuses a file over it and
 * takes one exactly at it, and a link in the commit that points outside the workspace is never followed.
 *
 * Run with `npm run test:container` from site/. Needs Docker and the agent image (AGENT_TEST_IMAGE,
 * `imgtest/agent:dev` by default); skipped when either is missing. One short-lived container at a time, named
 * `<HELPER_TEST_NAMESPACE>-commit-helper-…`, removed when its operation ends. Calls no model.
 */
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TEXT_SNIFF_BYTES } from '@agenthix/core'
import { helperDeps, runHelper, type HelperSpec } from '../../branches/helperContainer'
import { AUTHOR, at, makeOwner, write, type Owner } from '../../branches/__tests__/gitFixture'
import { aboutGitFile, forgetGitFileCopiesForTests, openGitFile, type GitFileDeps, type GitPlaceFile } from '../gitFiles'

const IMAGE = process.env.AGENT_TEST_IMAGE ?? 'imgtest/agent:dev'
const available = spawnSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }).status === 0
const contained = { ...helperDeps, contained: () => true, protectionsProblem: async () => null }

const loc = { ownerType: 'project' as const, ownerId: 'p1', workspaceId: 'w1', taskId: null }
const SMALL = 'a small file\n'
const LARGE = randomBytes(24 * 1024 * 1024)

let owner: Owner
let reads: string
let outside: string
let commit: string
let deps: GitFileDeps
const saved = { image: process.env.AGENT_IMAGE, ns: process.env.HOST_NAMESPACE }

beforeAll(() => {
  process.env.AGENT_IMAGE = IMAGE
  process.env.HOST_NAMESPACE = process.env.HELPER_TEST_NAMESPACE ?? 'lp-lane-p1-site'
})
afterAll(() => {
  process.env.AGENT_IMAGE = saved.image
  process.env.HOST_NAMESPACE = saved.ns
})

/** The helper runs as uid 1001, as the site's storage is owned in the image: what it writes or reads must be open to it. */
const open = (dir: string) => fs.chmodSync(dir, 0o777)
const run = (spec: HelperSpec, request: Record<string, unknown>) => {
  if (spec.out) open(spec.out.dir)
  return runHelper(spec, request, contained)
}

beforeEach(async () => {
  owner = makeOwner()
  reads = fs.mkdtempSync(path.join(os.tmpdir(), 'git-file-reads-'))
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'git-file-outside-'))
  for (const d of [owner.root, path.dirname(owner.ws), owner.ws, path.join(owner.root, 'clones')]) open(d)
  fs.writeFileSync(path.join(outside, 'secret'), 'do not read')
  write(owner.ws, 'small.txt', SMALL)
  fs.writeFileSync(path.join(owner.ws, 'large.bin'), LARGE)
  fs.symlinkSync(path.join(outside, 'secret'), path.join(owner.ws, 'leak'))
  fs.symlinkSync('/etc', path.join(owner.ws, 'etc-link'))
  const init = await run(
    { workspaceId: 'w1', ws: { dir: owner.ws, readOnly: false }, network: false, timeoutMs: 120_000 },
    { op: 'init', author: AUTHOR, at: at(), message: 'First version', large: 64 * 1024 * 1024, ignored: [] },
  )
  commit = (init.version as { commit: string }).commit
  deps = {
    codeDir: async () => owner.ws,
    helper: (spec, request) => run(spec, request),
    root: () => path.join(reads, 'reads'),
    now: () => Date.now(),
  }
})
afterEach(async () => {
  await forgetGitFileCopiesForTests()
  for (const dir of [owner.root, reads, outside]) fs.rmSync(dir, { recursive: true, force: true })
})

const ref = (p: string): GitPlaceFile => ({ space: 'place', loc, path: p, commit })
const bytes = async (p: string) => {
  const opened = await openGitFile(ref(p), 'files.serve', deps)
  if (!opened.ok) return opened.refusal
  try { return await opened.handle.readFile() } finally { await opened.handle.close() }
}
const outFor = (p: string, max?: number) => run(
  { workspaceId: 'w1', ws: { dir: owner.ws, readOnly: true }, out: { dir: fs.mkdtempSync(path.join(reads, 'out-')) }, network: false, timeoutMs: 120_000 },
  { op: 'fileOut', commit, path: p, ...(max === undefined ? {} : { max }) },
)

describe.skipIf(!available)('a workspace file at a commit, through the commit helper in its container @SC-1896', () => {
  it('describes and serves a small file whole', async () => {
    expect(await aboutGitFile(ref('small.txt'), 'file.about', deps)).toMatchObject({ ok: true, size: SMALL.length, looksLikeText: true })
    expect((await bytes('small.txt') as Buffer).toString()).toBe(SMALL)
  })

  it('serves a large file whole, and describes it though only its first bytes are read', async () => {
    const about = await aboutGitFile(ref('large.bin'), 'file.about', deps)
    expect(about).toMatchObject({ ok: true, size: LARGE.length, looksLikeText: false })
    const served = await bytes('large.bin') as Buffer
    expect(served.length).toBe(LARGE.length)
    expect(createHash('sha256').update(served).digest('hex')).toBe(createHash('sha256').update(LARGE).digest('hex'))
    expect(TEXT_SNIFF_BYTES).toBeLessThan(LARGE.length)
  })

  it('takes a file exactly at the size limit and refuses one a byte over it', async () => {
    expect(await outFor('large.bin', LARGE.length)).toMatchObject({ exists: true, size: LARGE.length })
    expect(await outFor('large.bin', LARGE.length - 1)).toMatchObject({ refused: 'tooLarge' })
  })

  it('follows no link of the commit that points outside the workspace', async () => {
    for (const p of ['leak', 'etc-link', 'etc-link/passwd']) {
      expect(await aboutGitFile(ref(p), 'file.about', deps)).toEqual({ ok: false, refusal: 'not-found' })
      expect(await bytes(p)).toBe('not-found')
    }
    expect(await outFor('leak')).toMatchObject({ exists: false })
  })
})
