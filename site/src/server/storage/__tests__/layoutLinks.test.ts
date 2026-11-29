/**
 * A run mounts its place's `container/`, so an agent can replace `files/`,
 * `workspaces/` or one workspace with a link — to another project's storage on
 * this site, to its own place's protected `knowledge/` or `code/` beside
 * `container/`, or anywhere else. Nothing that resolves a location's directory
 * may then treat the link's target as the location (storage spec security rule 3).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

vi.mock('#db', () => ({ prisma: {} }))

import { listFiles, statFile } from '../locationFileMethods'
import { removeLocation } from '../locationRemove'
import { getCodeDir, getKnowledgeDir, placeContainerDir } from '../paths'
import { resolveBoundaryOverrideDir } from '../../../packages/boundaryOverrides'
import { placeFilesHome, workspaceHome } from '../../../packages/placeSkillHomes'

const mine = { ownerType: 'project' as const, ownerId: 'proj-mine' }
const theirs = { ownerType: 'project' as const, ownerId: 'proj-theirs' }

let root: string
const savedSiteRoot = process.env.SITE_ROOT

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'site-root-'))
  process.env.SITE_ROOT = root
  const other = placeContainerDir(theirs.ownerType, theirs.ownerId)
  await fs.mkdir(path.join(other, 'files', '.agents', 'agents', 'agent-1'), { recursive: true })
  await fs.mkdir(path.join(other, 'files', '.agents', 'skills'), { recursive: true })
  await fs.writeFile(path.join(other, 'files', 'secret-plan.md'), 'theirs')
  await fs.mkdir(path.join(other, 'workspaces', 'ws-1'), { recursive: true })
  await fs.writeFile(path.join(other, 'workspaces', 'ws-1', 'keep.txt'), 'keep me')
  await fs.mkdir(placeContainerDir(mine.ownerType, mine.ownerId), { recursive: true })
})

afterEach(async () => {
  if (savedSiteRoot === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = savedSiteRoot
  await fs.rm(root, { recursive: true, force: true })
})

const linkMine = (folder: string) =>
  fs.symlink(path.join(placeContainerDir(theirs.ownerType, theirs.ownerId), folder), path.join(placeContainerDir(mine.ownerType, mine.ownerId), folder))

describe("a location whose folder was replaced by a link to its own place's protected half (adr-0199) @SC-2271", () => {
  const mineIn = (...parts: string[]) => path.join(placeContainerDir(mine.ownerType, mine.ownerId), ...parts)

  beforeEach(async () => {
    const knowledge = getKnowledgeDir(mine.ownerType, mine.ownerId)
    await fs.mkdir(path.join(knowledge, 'pages'), { recursive: true })
    await fs.writeFile(path.join(knowledge, 'pages', 'secret.md'), 'knowledge')
    const main = getCodeDir({ ...mine, workspaceId: 'ws-2' })
    await fs.mkdir(path.join(main, '.git'), { recursive: true })
    await fs.writeFile(path.join(main, 'main.txt'), 'main')
  })

  it('lists and reads nothing of knowledge/ through files/ linked to it, even by a relative link', async () => {
    await fs.symlink('../knowledge/pages', mineIn('files'))
    await expect(listFiles({ loc: mine })).rejects.toThrow(/outside/i)
    await expect(statFile({ loc: mine, relPath: 'secret.md' })).rejects.toThrow(/outside/i)
    expect(await placeFilesHome(mine)).toBeNull()
  })

  it("lists nothing of code/ through a workspace's folder linked to its main", async () => {
    await fs.mkdir(mineIn('workspaces'), { recursive: true })
    await fs.symlink('../../code/ws-2', mineIn('workspaces', 'ws-1'))
    await expect(listFiles({ loc: { ...mine, workspaceId: 'ws-1' } })).rejects.toThrow(/outside/i)
    expect(await workspaceHome(mine, 'ws-1')).toBeNull()
  })

  it('removes nothing of knowledge/ or code/ through such links, only the links', async () => {
    await fs.symlink('../knowledge', mineIn('files'))
    await fs.mkdir(mineIn('workspaces'), { recursive: true })
    await fs.symlink('../../code', mineIn('workspaces', 'ws-1'))
    await removeLocation({ loc: mine }).catch(() => null)
    await removeLocation({ loc: { ...mine, workspaceId: 'ws-1' } }).catch(() => null)
    expect(await fs.readFile(path.join(getKnowledgeDir(mine.ownerType, mine.ownerId), 'pages', 'secret.md'), 'utf8')).toBe('knowledge')
    expect(await fs.readFile(path.join(getCodeDir({ ...mine, workspaceId: 'ws-2' }), 'main.txt'), 'utf8')).toBe('main')
  })
})

describe('a location whose folder was replaced by a link', () => {
  it('refuses to list Files through a linked files folder', async () => {
    await linkMine('files')
    await expect(listFiles({ loc: mine })).rejects.toThrow(/outside/i)
    await expect(statFile({ loc: mine, relPath: 'secret-plan.md' })).rejects.toThrow(/outside/i)
  })

  it('refuses to list a workspace through a linked workspaces folder', async () => {
    await linkMine('workspaces')
    await expect(listFiles({ loc: { ...mine, workspaceId: 'ws-1' } })).rejects.toThrow(/outside/i)
  })

  it('reads no override or shared skills through a linked files folder', async () => {
    await linkMine('files')
    expect(await resolveBoundaryOverrideDir(mine, 'agent-1')).toBeNull()
    expect(await placeFilesHome(mine)).toBeNull()
  })

  it('reads no workspace skills through a linked workspaces folder', async () => {
    await linkMine('workspaces')
    expect(await workspaceHome(mine, 'ws-1')).toBeNull()
  })

  it('refuses to remove a workspace through a linked workspaces folder, and leaves the other one alone', async () => {
    await linkMine('workspaces')
    await expect(removeLocation({ loc: { ...mine, workspaceId: 'ws-1' } })).rejects.toThrow(/outside/i)
    expect(await fs.readFile(path.join(placeContainerDir(theirs.ownerType, theirs.ownerId), 'workspaces', 'ws-1', 'keep.txt'), 'utf8')).toBe('keep me')
  })

  it('still lists Files that are where the layout puts them', async () => {
    await fs.mkdir(path.join(placeContainerDir(mine.ownerType, mine.ownerId), 'files'))
    await fs.writeFile(path.join(placeContainerDir(mine.ownerType, mine.ownerId), 'files', 'ROADMAP.md'), '# r')
    const { entries } = await listFiles({ loc: mine })
    expect(entries.map(e => e.name)).toEqual(['ROADMAP.md'])
  })
})
