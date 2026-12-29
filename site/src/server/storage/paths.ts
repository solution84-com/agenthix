/**
 * Storage paths (ADR-0039, adr-0199)
 * ==================================
 * Nested storage keyed by immutable id. Ownership is encoded in the path and the
 * path is DERIVED from (ownerType, ownerId, workspaceId?) — never stored.
 *
 *   {STORAGE_ROOT}/{ownerType-plural}/{ownerId}/                 the place's folder: never mounted
 *   ├── container/                                              the one storage bind, at /{plural}/{ownerId}
 *   │   ├── files/  workspaces/{id}/  tasks/{id}/  members/{id}/  clones/{id}/
 *   ├── knowledge/                                              protected: pages/, versions/
 *   └── code/{workspaceId}/                                     protected: each repository's main
 *
 * Under `container/` is what every container of the owner gets, read-write; everything beside it is protected by never
 * being mounted, and only the site writes it. A folder added later beside `container/` is protected by default, and
 * inside it writable by every container of the owner: where it goes is a security decision.
 *
 * Names are display labels only (rename-safe). Owner is permanent (move-free).
 *
 * This is now the ONLY place the layout is written down. hq used to keep a copy
 * of it, kept in step by a drift test on each side; hq names a location by its
 * owner and asks the site for everything else, so the copy is gone and the
 * layout lives on the side that has the disk.
 *
 * `LocationRef` is core's and is re-exported rather than redeclared, so the two
 * apps and the wire cannot disagree about the shape of a location.
 */
import path from 'node:path'
import { getSiteRoot } from '../../agents/agentDiskPaths'
import { assertOurs } from '../homes/homes'
import type { WorkspaceOwnerType } from '@prisma/client'
import type { KnowledgeOwnerRef, KnowledgeOwnerType, LocationRef } from '@agenthix/core'

export type { LocationRef }

export function getStorageRoot(): string {
  return getSiteRoot()
}

const PLURAL: Record<WorkspaceOwnerType, string> = {
  project: 'projects',
  user: 'users',
}

/** No leading dot, no separator: `.`, `..` and anything path-shaped are not ids. `projects/.` is every project's storage. */
export const SAFE_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/

// ids are system-generated uuids; guard anyway so a crafted id can't escape the root.
function assertSafeId(id: string): void {
  if (!SAFE_ID.test(id) || id.includes('..')) {
    throw new Error(`Unsafe storage id: ${JSON.stringify(id)}`)
  }
}

/** The writable half of a place's folder: the one thing any container is given of it (adr-0199). */
export const PLACE_CONTAINER_FOLDER = 'container'

/** Where one owner kind's places are, for a walk over every place on this site. */
export function getOwnerKindDir(ownerType: WorkspaceOwnerType): string {
  return ownerKindDirIn(getStorageRoot(), ownerType)
}

/** `getOwnerKindDir` under a storage root given by the caller. */
export function ownerKindDirIn(root: string, ownerType: WorkspaceOwnerType): string {
  return path.join(root, PLURAL[ownerType])
}

/**
 * A place's whole folder (`projects/<id>/`, `users/<id>/`): never mounted into any container, so nothing a container
 * writes runs through it, and the site may act on `knowledge/` and `code/` in it (storage spec section 9). Only the
 * site's own whole-place work starts here: removing a place, listing the places it holds.
 */
export function placeDir(ownerType: WorkspaceOwnerType, ownerId: string): string {
  assertOurs({ ownerType, ownerId })
  return placeDirIn(getStorageRoot(), ownerType, ownerId)
}

/**
 * The place's `container/` half: the source of the one storage bind every container of the owner gets, and the root
 * every site walk inside agent-writable storage starts from (storage spec section 9, item 4). Inside a container it is
 * the mount point itself, which cannot be moved or replaced from inside.
 */
export function placeContainerDir(ownerType: WorkspaceOwnerType, ownerId: string): string {
  assertOurs({ ownerType, ownerId })
  return placeContainerDirIn(getStorageRoot(), ownerType, ownerId)
}

/** `placeDir` under a storage root given by the caller: the root as Docker on this machine names it. */
export function placeDirIn(root: string, ownerType: WorkspaceOwnerType, ownerId: string): string {
  assertSafeId(ownerId)
  return path.join(ownerKindDirIn(root, ownerType), ownerId)
}

/** `placeContainerDir` under a storage root given by the caller: the one bind's source as Docker is given it. */
export function placeContainerDirIn(root: string, ownerType: WorkspaceOwnerType, ownerId: string): string {
  return path.join(placeDirIn(root, ownerType, ownerId), PLACE_CONTAINER_FOLDER)
}

/**
 * Where a container sees its place's `container/` half: the site path with the site root and `container/` removed,
 * `/projects/<id>` or `/users/<id>`, unchanged from before the split so a harness's sessions, filed by working
 * directory, still resume (ADR-0074). Every container-side path is built from this.
 */
export function placeMountPath(ownerType: WorkspaceOwnerType, ownerId: string): string {
  assertSafeId(ownerId)
  return `/${PLURAL[ownerType]}/${ownerId}`
}

export function locationDir(ref: LocationRef): string {
  const base = placeContainerDir(ref.ownerType, ref.ownerId)
  if (ref.taskId) {
    // taskId and workspaceId are mutually exclusive — taskId takes precedence
    assertSafeId(ref.taskId)
    return path.join(base, 'tasks', ref.taskId)
  }
  if (ref.workspaceId) {
    assertSafeId(ref.workspaceId)
    return path.join(base, 'workspaces', ref.workspaceId)
  }
  return path.join(base, 'files')
}

/** Returns the host dir for a task's working files, keyed by immutable task id. */
export function getTaskDir(ownerType: WorkspaceOwnerType, ownerId: string, taskId: string): string {
  return locationDir({ ownerType, ownerId, taskId })
}

export function getFilesDir(ownerType: WorkspaceOwnerType, ownerId: string): string {
  return locationDir({ ownerType, ownerId })
}

export function getWorkspaceDir(ws: { ownerType: WorkspaceOwnerType; ownerId: string; id: string }): string {
  return locationDir({ ownerType: ws.ownerType, ownerId: ws.ownerId, workspaceId: ws.id })
}

/**
 * The code space (adr-0173, adr-0199): `{place}/code/<workspace id>/`, where a repository workspace's `main` lives.
 * Beside the place's `container/`, never in it, so no container can write it or change the path to it: it is mounted
 * read-only at the workspace's usual place in the boundary, the commit helper is given it, and every git command the
 * site runs on the repository runs here.
 */
export function getCodeDir(ws: { ownerType: WorkspaceOwnerType; ownerId: string; workspaceId: string }): string {
  assertSafeId(ws.workspaceId)
  return path.join(getCodeOwnerDir(ws.ownerType, ws.ownerId), ws.workspaceId)
}

/** One place's code space, holding a folder per repository workspace. */
export function getCodeOwnerDir(ownerType: WorkspaceOwnerType, ownerId: string): string {
  return path.join(placeDir(ownerType, ownerId), 'code')
}

/**
 * Where the site works on a copy of a boundary's files before putting a result back (adr-0173): turning a workspace
 * into a repository builds the repository here first, and backing `files/` up to GitHub makes its first push from
 * here. Site-only, and in the place's own code space, so a finished repository is renamed into place even where each
 * place has a disk of its own. No workspace's id starts with a dot.
 */
export function getCodeWorkDir(ownerType: WorkspaceOwnerType, ownerId: string): string {
  return path.join(getCodeOwnerDir(ownerType, ownerId), '.work')
}

/**
 * A person's own area inside a project (close-out spec §6.1) — their drafts and
 * their agenda. A project is shared storage, and this is that person's folder on
 * it: visible to the project like everything else there, so someone who wants
 * something private works in their own storage instead.
 *
 * It is a folder inside the place's one bind, as `tasks/` is, never a bind of its
 * own — which also keeps the mount set a function of the owner alone (ADR-0057).
 */
export function getMemberDir(projectId: string, userId: string): string {
  assertSafeId(userId)
  return path.join(placeContainerDir('project', projectId), 'members', userId)
}

/**
 * An owner's knowledge root (agent knowledge spec, part 2, *Where it is stored*), holding `pages/` and `versions/`:
 * a place's is `{place}/knowledge/`, beside its `container/` and never mounted, so the only way to change it is the
 * gate (`../knowledge/gate.ts`); the organisation's, which has no place, is `{STORAGE_ROOT}/knowledge/org/<id>`, and
 * its id is always `KNOWLEDGE_ORG_OWNER_ID`.
 */
export function getKnowledgeDir(ownerType: KnowledgeOwnerType, ownerId: string): string {
  if (ownerType === 'org') {
    assertSafeId(ownerId)
    return path.join(getStorageRoot(), 'knowledge', 'org', ownerId)
  }
  return path.join(placeDir(ownerType, ownerId), 'knowledge')
}

/** Where the organisation's knowledge roots are, for a walk over every owner (pruning). A place's is in its folder. */
export function getOrgKnowledgeKindDir(): string {
  return path.join(getStorageRoot(), 'knowledge', 'org')
}

/** The pages themselves, in any sections: `pages/<sections…>/<page>.md`. */
export function knowledgePagesDir(owner: KnowledgeOwnerRef): string {
  return path.join(getKnowledgeDir(owner.ownerType, owner.ownerId), 'pages')
}

/** Earlier and deleted pages: `versions/<page path>/<version id>.md` (`../knowledge/versionStore.ts`). */
export function knowledgeVersionsDir(owner: KnowledgeOwnerRef): string {
  return path.join(getKnowledgeDir(owner.ownerType, owner.ownerId), 'versions')
}

/**
 * A branch's copy in a place's `clones/`, read back from its path as this module builds it: the place's `container/`
 * half and the copy's id, or null for any other path. What mounts a copy into a container mounts that `container/` and
 * finds the copy inside it, never the copy's own path, which runs through folders a container writes (adr-0173), and
 * never the place's folder, which holds `knowledge/` and `code/` (adr-0199).
 */
export function boundaryCopyOf(dir: string): { boundary: string; copyId: string; containerRoot: string } | null {
  const rel = path.relative(getStorageRoot(), path.resolve(dir)).split(path.sep)
  if (rel.length !== 5 || rel[2] !== PLACE_CONTAINER_FOLDER || rel[3] !== 'clones') return null
  const [plural, ownerId, , , copyId] = rel
  const ownerType = (Object.keys(PLURAL) as WorkspaceOwnerType[]).find(t => PLURAL[t] === plural)
  if (!ownerType) return null
  try {
    assertSafeId(ownerId)
    assertSafeId(copyId)
  } catch {
    return null
  }
  return { boundary: placeContainerDir(ownerType, ownerId), copyId, containerRoot: placeMountPath(ownerType, ownerId) }
}
