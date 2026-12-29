// @vitest-environment node
/**
 * The storage layout (storage spec section 7, adr-0199), and the guard that keeps a crafted id inside it.
 *
 * A place's folder is never mounted: its `container/` half is the one storage bind, and `knowledge/` and `code/` sit
 * beside it, protected. `getMemberDir` matters most among the joins: a person's own area inside a project is keyed by
 * a user id, and `assertSafeId` is the whole of what stops `../` in it resolving outside the owner's storage.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import path from 'node:path'
import {
  locationDir,
  getFilesDir,
  getWorkspaceDir,
  getTaskDir,
  placeDir,
  placeContainerDir,
  placeMountPath,
  getMemberDir,
  getKnowledgeDir,
  getCodeDir,
  getCodeOwnerDir,
  getCodeWorkDir,
  knowledgePagesDir,
  knowledgeVersionsDir,
  boundaryCopyOf,
} from '../paths'
import * as paths from '../paths'

const savedSiteRoot = process.env.SITE_ROOT

beforeEach(() => {
  process.env.SITE_ROOT = '/site'
})

afterEach(() => {
  if (savedSiteRoot === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = savedSiteRoot
})

describe('a place is one folder, with its container/ half and its protected half', () => {
  it('keeps the place under its owner kind, and its writable half as container/ in it', () => {
    expect(placeDir('project', 'p1')).toBe('/site/projects/p1')
    expect(placeDir('user', 'u1')).toBe('/site/users/u1')
    expect(placeContainerDir('project', 'p1')).toBe('/site/projects/p1/container')
    expect(placeContainerDir('user', 'u1')).toBe('/site/users/u1/container')
  })

  it('is seen inside a container at the same path as before, the site root removed and no container/ in it', () => {
    expect(placeMountPath('project', 'p1')).toBe('/projects/p1')
    expect(placeMountPath('user', 'u1')).toBe('/users/u1')
  })

  it("puts a place's knowledge and code beside container/, never in it", () => {
    expect(getKnowledgeDir('project', 'p1')).toBe('/site/projects/p1/knowledge')
    expect(getKnowledgeDir('user', 'u1')).toBe('/site/users/u1/knowledge')
    expect(getCodeOwnerDir('project', 'p1')).toBe('/site/projects/p1/code')
    expect(getCodeDir({ ownerType: 'project', ownerId: 'p1', workspaceId: 'ws1' })).toBe('/site/projects/p1/code/ws1')
    for (const [kind, id] of [['project', 'p1'], ['user', 'u1']] as const) {
      const writable = placeContainerDir(kind, id) + path.sep
      expect(getKnowledgeDir(kind, id).startsWith(writable)).toBe(false)
      expect(getCodeOwnerDir(kind, id).startsWith(writable)).toBe(false)
      expect(getKnowledgeDir(kind, id).startsWith(placeDir(kind, id) + path.sep)).toBe(true)
    }
  })

  it("keeps the organisation's knowledge outside every place, and builds a repository in its own", () => {
    expect(getKnowledgeDir('org', 'org')).toBe('/site/knowledge/org/org')
    expect(getCodeWorkDir('project', 'p1')).toBe('/site/projects/p1/code/.work')
  })

  it('keeps pages and versions apart under the knowledge root', () => {
    expect(knowledgePagesDir({ ownerType: 'project', ownerId: 'p1' })).toBe('/site/projects/p1/knowledge/pages')
    expect(knowledgeVersionsDir({ ownerType: 'org', ownerId: 'org' })).toBe('/site/knowledge/org/org/versions')
  })

  it('has no artefacts folder any more (storage spec section 7)', () => {
    expect('getArtefactsDir' in paths).toBe(false)
  })
})

describe('a location resolves to a directory in its place\'s container/ half', () => {
  it("names an owner's own files, plural by owner kind", () => {
    expect(getFilesDir('project', 'p1')).toBe('/site/projects/p1/container/files')
    expect(getFilesDir('user', 'u1')).toBe('/site/users/u1/container/files')
  })

  it('names a workspace', () => {
    expect(getWorkspaceDir({ ownerType: 'project', ownerId: 'p1', id: 'ws1' }))
      .toBe('/site/projects/p1/container/workspaces/ws1')
    expect(locationDir({ ownerType: 'user', ownerId: 'u1', workspaceId: 'ws9' }))
      .toBe('/site/users/u1/container/workspaces/ws9')
  })

  it('names a task by its immutable id', () => {
    expect(locationDir({ ownerType: 'project', ownerId: 'p1', taskId: 'task-uuid-abc' }))
      .toBe('/site/projects/p1/container/tasks/task-uuid-abc')
    expect(getTaskDir('project', 'p1', 'task-uuid-abc'))
      .toBe(locationDir({ ownerType: 'project', ownerId: 'p1', taskId: 'task-uuid-abc' }))
  })

  it('takes taskId over workspaceId, so two derivations cannot disagree', () => {
    expect(locationDir({ ownerType: 'project', ownerId: 'p1', taskId: 'task-uuid-abc', workspaceId: 'ws1' }))
      .toBe('/site/projects/p1/container/tasks/task-uuid-abc')
  })

  it('separates two owners of the same kind, and two kinds of the same id', () => {
    expect(placeDir('project', 'aaaa')).not.toBe(placeDir('project', 'bbbb'))
    expect(placeContainerDir('project', 'p1')).not.toBe(placeContainerDir('user', 'p1'))
  })
})

describe("a person's own area inside a project", () => {
  it('sits under the project\'s container/ half, keyed by the person', () => {
    expect(getMemberDir('p1', 'u1')).toBe('/site/projects/p1/container/members/u1')
    expect(getMemberDir('p1', 'u1')).not.toBe(getMemberDir('p1', 'u2'))
  })
})

describe("a branch's copy is read back from its path", () => {
  it('finds the container/ half as the boundary, never the place\'s folder', () => {
    expect(boundaryCopyOf('/site/projects/p1/container/clones/c1'))
      .toEqual({ boundary: '/site/projects/p1/container', copyId: 'c1', containerRoot: '/projects/p1' })
  })

  it('reads any other path as no copy, the old layout included', () => {
    expect(boundaryCopyOf('/site/projects/p1/clones/c1')).toBeNull()
    expect(boundaryCopyOf('/site/projects/p1/knowledge/clones/c1')).toBeNull()
    expect(boundaryCopyOf('/site/projects/../x/container/clones/c1')).toBeNull()
    expect(boundaryCopyOf('/site/projects/p1/container/clones/c1/sub')).toBeNull()
  })
})

describe('a crafted id cannot escape the location it names', () => {
  it('refuses an owner id that climbs out or is absolute', () => {
    expect(() => placeDir('project', '../etc')).toThrow(/Unsafe/)
    expect(() => placeContainerDir('project', '/abs')).toThrow(/Unsafe/)
    expect(() => placeMountPath('project', '../etc')).toThrow(/Unsafe/)
    expect(() => getFilesDir('project', '../etc')).toThrow(/Unsafe/)
  })

  it('refuses a workspace or task id that climbs out or is absolute', () => {
    expect(() => locationDir({ ownerType: 'project', ownerId: 'p1', workspaceId: '../x' })).toThrow(/Unsafe/)
    expect(() => locationDir({ ownerType: 'project', ownerId: 'p1', taskId: '../etc' })).toThrow(/Unsafe/)
    expect(() => locationDir({ ownerType: 'project', ownerId: 'p1', taskId: '/abs' })).toThrow(/Unsafe/)
    expect(() => getTaskDir('project', 'p1', '../../root')).toThrow(/Unsafe/)
    expect(() => getCodeDir({ ownerType: 'project', ownerId: 'p1', workspaceId: '../knowledge' })).toThrow(/Unsafe/)
  })

  it('refuses a member directory built from either crafted id', () => {
    expect(() => getMemberDir('p1', '../etc')).toThrow(/Unsafe/)
    expect(() => getMemberDir('../etc', 'u1')).toThrow(/Unsafe/)
  })

  it('refuses `.` and an empty or blank id, which name the folder shared by every owner (F-site-13-03, F-site-18-02)', () => {
    for (const bad of ['.', '', ' ', '.hidden']) {
      expect(() => placeDir('project', bad)).toThrow(/Unsafe/)
      expect(() => getKnowledgeDir('project', bad)).toThrow(/Unsafe/)
    }
    for (const bad of ['.', ' ', '.hidden']) {
      expect(() => locationDir({ ownerType: 'project', ownerId: 'p1', workspaceId: bad })).toThrow(/Unsafe/)
      expect(() => locationDir({ ownerType: 'user', ownerId: 'u1', taskId: bad })).toThrow(/Unsafe/)
    }
  })

  it('refuses a crafted knowledge owner id', () => {
    expect(() => getKnowledgeDir('project', '../etc')).toThrow(/Unsafe/)
    expect(() => knowledgePagesDir({ ownerType: 'org', ownerId: '/abs' })).toThrow(/Unsafe/)
  })
})
