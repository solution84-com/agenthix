/**
 * `location.listKnowledge`, addressed by the owner, and the deprecated
 * `location.listArtefacts`, which answers empty: the 0.2 layout has no
 * artefacts folder (storage spec section 7), so nothing an agent leaves where
 * the old layout kept one is listed.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  LOCATION_FILE_METHODS,
  LocationFileError,
  type LocationListArtefactsParams,
  type LocationListKnowledgeParams,
  type LocationReadKnowledgeParams,
} from '@agenthix/core'

vi.mock('#db', () => ({ prisma: {} }))

import {
  listArtefacts,
  listArtefactsParams,
  listKnowledgeParams,
  readKnowledgeParams,
} from '../ownerFolderMethods'
import { channelMethods } from '../../hq/channelMethods'
import { getFilesDir, placeContainerDir } from '../paths'

const owner = { ownerType: 'project' as const, ownerId: 'proj-0001' }

let root: string
let outside: string
let artefacts: string
const savedSiteRoot = process.env.SITE_ROOT

async function writeAt(file: string, body: string, when: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, body)
  await fs.utimes(file, new Date(when), new Date(when))
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'site-root-'))
  outside = await fs.mkdtemp(path.join(os.tmpdir(), 'site-outside-'))
  process.env.SITE_ROOT = root
  artefacts = path.join(placeContainerDir(owner.ownerType, owner.ownerId), 'artefacts')
  await fs.mkdir(getFilesDir(owner.ownerType, owner.ownerId), { recursive: true })
  await fs.writeFile(path.join(outside, 'secret.md'), 'not yours\n')
})

afterEach(async () => {
  if (savedSiteRoot === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = savedSiteRoot
  await fs.rm(root, { recursive: true, force: true })
  await fs.rm(outside, { recursive: true, force: true })
})

describe('location.listArtefacts, deprecated @SC-780', () => {
  it('answers empty, even for files an agent left where the old layout kept artefacts', async () => {
    await writeAt(path.join(artefacts, 'older.md'), 'one\n', '2026-01-01T00:00:00.000Z')
    await fs.symlink(path.join(outside, 'secret.md'), path.join(artefacts, 'escape.md'))
    expect(await listArtefacts(owner)).toEqual({ entries: [] })
  })

  it('refuses a payload it does not accept as invalid', async () => {
    const err = await listArtefacts({ ...owner, ownerId: '' }).then(() => null, (e: unknown) => e as LocationFileError)
    expect(err?.code).toBe('invalid')
  })
})

describe('the wire', () => {
  it('registers both listings on the control channel under the names core publishes', () => {
    expect(channelMethods[LOCATION_FILE_METHODS.listArtefacts]).toBeTypeOf('function')
    expect(channelMethods[LOCATION_FILE_METHODS.listKnowledge]).toBeTypeOf('function')
  })

  it('validates exactly the fields each core params type declares, and no caller', () => {
    const listA: Record<keyof LocationListArtefactsParams, true> = { ownerType: true, ownerId: true }
    const listK: Record<keyof LocationListKnowledgeParams, true> = { ownerType: true, ownerId: true }
    const readK: Record<keyof LocationReadKnowledgeParams, true> = { ownerType: true, ownerId: true, relPath: true, maxBytes: true, versionId: true }
    const pairs: [{ shape: object }, object][] = [
      [listArtefactsParams, listA],
      [listKnowledgeParams, listK],
      [readKnowledgeParams, readK],
    ]
    for (const [schema, expected] of pairs) {
      expect(Object.keys(schema.shape).sort()).toEqual(Object.keys(expected).sort())
      expect(Object.keys(schema.shape)).not.toContain('userId')
    }
  })

  it('lists and searches the organisation\'s knowledge by its one id only @SC-1391 @SC-1393', () => {
    expect(listKnowledgeParams.safeParse({ ownerType: 'org', ownerId: 'org' }).success).toBe(true)
    expect(listKnowledgeParams.safeParse({ ownerType: 'org', ownerId: 'other' }).success).toBe(false)
  })
})

describe('the knowledge methods', () => {
  it('reads a kept version, and the organisation\'s knowledge by its one id @SC-1390 @SC-1392', () => {
    expect(readKnowledgeParams.safeParse({ ...owner, relPath: 'a.md', maxBytes: 10 }).success).toBe(true)
    expect(readKnowledgeParams.safeParse({ ...owner, relPath: 'a.md', maxBytes: 10, versionId: 'v1' }).success).toBe(true)
    expect(readKnowledgeParams.safeParse({ ownerType: 'org', ownerId: 'org', relPath: 'a.md', maxBytes: 10 }).success).toBe(true)
    expect(readKnowledgeParams.safeParse({ ownerType: 'org', ownerId: 'other', relPath: 'a.md', maxBytes: 10 }).success).toBe(false)
  })
})
