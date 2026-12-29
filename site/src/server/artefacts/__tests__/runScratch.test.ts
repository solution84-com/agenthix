/**
 * What the site makes for a run's scratch folder (storage spec section 8, security rules 2 and 10): the runner's
 * scratch root holds one folder per conversation, made afresh as each of its runs starts, with the run's own folder
 * in it; the launcher grants a command its own conversation's folder only. Nothing is followed through a link, and a
 * run whose role only reads gets nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ContainerKey } from '../../../agents/runtime/containerTypes'
import {
  forgetRunScratch, prepareRunScratch, registerRunScratch, releaseRunScratch, runScratchFor, runScratchMountArgs,
  runScratchOf, RUN_SCRATCH_CONTAINER_DIR,
} from '../runScratch'

const KEY: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } }
const RO: ContainerKey = { ...KEY, mode: 'ro' }

let root: string
let scratch: string
const saved = process.env.SITE_ROOT
const exists = (p: string) => fs.lstat(p).then(() => true, () => false)

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'run-scratch-')))
  process.env.SITE_ROOT = root
  forgetRunScratch()
  scratch = runScratchFor(KEY)
})
afterEach(async () => {
  forgetRunScratch()
  if (saved === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = saved
  await fs.rm(root, { recursive: true, force: true })
})

describe("a run's scratch folder", () => {
  it("is its conversation's folder, made as the run starts, with the run's own folder going in it", async () => {
    await registerRunScratch('run1', 's1', KEY)
    expect((await fs.lstat(path.join(scratch, 's1'))).isDirectory()).toBe(true)
    expect(await fs.readdir(path.join(scratch, 's1'))).toEqual([])
    expect(runScratchOf('run1', 's1')).toMatchObject({ serverRoot: scratch, sessionId: 's1' })
  })

  it('is kept, with what is in it, when the same run goes on in a new container', async () => {
    await registerRunScratch('run1', 's1', KEY)
    await fs.mkdir(path.join(scratch, 's1', 'run1'))
    await fs.writeFile(path.join(scratch, 's1', 'run1', 'index.html'), 'draft')
    await registerRunScratch('run1', 's1', KEY)
    expect(await fs.readFile(path.join(scratch, 's1', 'run1', 'index.html'), 'utf8')).toBe('draft')
    await releaseRunScratch('run1')
    expect(await exists(path.join(scratch, 's1', 'run1'))).toBe(false)
  })

  it("is made afresh for each run of the conversation, so nothing of an earlier run's is left, and no other conversation's is touched", async () => {
    await registerRunScratch('run1', 's1', KEY)
    await fs.mkdir(path.join(scratch, 's1', 'run1', 'a'), { recursive: true })
    await fs.writeFile(path.join(scratch, 's1', 'run1', 'a', 'index.html'), 'draft')
    await registerRunScratch('run9', 's9', KEY)
    await fs.writeFile(path.join(scratch, 's9', 'kept.txt'), 'theirs')
    // Held open, as a leftover command's rule holds it, so its inode number cannot be reused for the new folder.
    const old = await fs.open(path.join(scratch, 's1'), 'r')
    try {
      const { ino } = await old.stat()
      // run1's folder was left behind (its removal failed, say): the next run of s1 starts with none of it.
      forgetRunScratch()
      await registerRunScratch('run2', 's1', KEY)
      expect(await fs.readdir(path.join(scratch, 's1'))).toEqual([])
      // A new folder, not the old one emptied: a rule a leftover command holds is on the old one.
      expect((await fs.stat(path.join(scratch, 's1'))).ino).not.toBe(ino)
    } finally {
      await old.close()
    }
    expect(await fs.readFile(path.join(scratch, 's9', 'kept.txt'), 'utf8')).toBe('theirs')
  })

  it("replaces a link standing where the conversation's folder goes, never touching what it points at", async () => {
    await fs.mkdir(scratch, { recursive: true })
    await fs.mkdir(path.join(root, 'elsewhere'))
    await fs.writeFile(path.join(root, 'elsewhere', 'keep.txt'), 'x')
    await fs.symlink(path.join(root, 'elsewhere'), path.join(scratch, 's1'))
    await registerRunScratch('run1', 's1', KEY)
    expect((await fs.lstat(path.join(scratch, 's1'))).isDirectory()).toBe(true)
    expect(await fs.readdir(path.join(root, 'elsewhere'))).toEqual(['keep.txt'])
  })

  it("removes only the run's own folder as it ends, through no link", async () => {
    await registerRunScratch('run1', 's1', KEY)
    await fs.mkdir(path.join(scratch, 's1', 'run1', 'a'), { recursive: true })
    await fs.mkdir(path.join(scratch, 's2', 'run1'), { recursive: true })
    await releaseRunScratch('run1')
    expect(await exists(path.join(scratch, 's1', 'run1'))).toBe(false)
    expect(await exists(path.join(scratch, 's2', 'run1'))).toBe(true)
    expect(runScratchOf('run1', 's1')).toBeNull()
  })

  it("follows no link standing as the conversation's folder when the run ends", async () => {
    await registerRunScratch('run1', 's1', KEY)
    await fs.mkdir(path.join(root, 'elsewhere', 'run1'), { recursive: true })
    await fs.rm(path.join(scratch, 's1'), { recursive: true })
    await fs.symlink(path.join(root, 'elsewhere'), path.join(scratch, 's1'))
    await releaseRunScratch('run1')
    expect(await exists(path.join(root, 'elsewhere', 'run1'))).toBe(true)
  })

  it('is given to no run whose ids are not one plain name each', async () => {
    for (const [run, session] of [['run1', '../s1'], ['run1', 's1/x'], ['..', 's1'], ['run1', '-s1'], ['run1', '']]) {
      await registerRunScratch(run, session, KEY)
      expect(runScratchOf(run, session), `${run} ${session}`).toBeNull()
    }
    expect(await exists(path.join(scratch, '..', 's1'))).toBe(false)
  })
})

describe('a container whose role only reads @SC-2273', () => {
  it('has no scratch bind, no scratch root made, and its runs no scratch folder (security rule 10)', async () => {
    expect(runScratchMountArgs(RO)).toEqual([])
    await prepareRunScratch(RO)
    expect(await exists(runScratchFor(RO))).toBe(false)
    await registerRunScratch('run1', 's1', RO)
    expect(runScratchOf('run1', 's1')).toBeNull()
    expect(await exists(path.join(runScratchFor(RO), 's1'))).toBe(false)
  })

  it('while one whose role writes has the bind at /run/scratch, read-write', () => {
    expect(runScratchMountArgs(KEY)).toEqual(['-v', `${scratch}:${RUN_SCRATCH_CONTAINER_DIR}:rw`])
  })
})
