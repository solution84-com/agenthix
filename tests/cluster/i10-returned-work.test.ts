/**
 * I10: nothing outside a container acts on a path a container can change (ADR-0173). Here is the rule's own piece, the
 * walk through open folders. The return of a run's work from another machine is in overflow-runs.test.ts, and a link
 * over the network mount in files-of-another-machine.test.ts.
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { takeSnapshot } from '../../site/src/executor/snapshot'
import { closeDir, openDirPath, openRoot } from '../../site/src/agents/runtime/safeTree'
import { refuses, without } from './harness/guards'

let base = ''
const at = (...parts: string[]) => path.join(base, ...parts)

/** Writes a returned file at a path in the Site's tree, through open folders, or by its path when that guard is left out. */
async function putBack(tree: string, folder: string, name: string, content: string) {
  if (without('open-folder-walk')) return fs.writeFile(path.join(tree, folder, name), content)
  const root = await openRoot(tree)
  try {
    const dir = await openDirPath(root, folder)
    await fs.writeFile(path.join(dir!.real, name), content)
    await closeDir(dir!)
  } finally {
    await closeDir(root)
  }
}

beforeEach(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'returned-work-'))
  await fs.mkdir(at('site', 'notes'), { recursive: true })
  await fs.mkdir(at('outside'))
  await fs.writeFile(at('outside', 'secret'), 'secret')
})
afterEach(() => fs.rm(base, { recursive: true, force: true }))

describe('a symlink planted in a copy', () => {
  test('work with none returns to where it belongs', async () => {
    await putBack(at('site'), 'notes', 'file', 'work')
    expect(await fs.readFile(at('site', 'notes', 'file'), 'utf8')).toBe('work')
  })
  test('is copied as a link, never as what it leads to', async () => {
    await fs.symlink(at('outside'), at('site', 'planted'))
    await takeSnapshot(at('site'), at('copy'))
    expect((await fs.lstat(at('copy', 'planted'))).isSymbolicLink()).toBe(true)
  })
  refuses('open-folder-walk', 'is not followed when a file returns below it', async () => {
    await fs.symlink(at('outside'), at('site', 'planted'))
    await putBack(at('site'), 'planted', 'file', 'escaped').catch(() => {})
    expect(await fs.readdir(at('outside'))).toEqual(['secret'])
  })
})
