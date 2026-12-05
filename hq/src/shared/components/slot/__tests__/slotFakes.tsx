/**
 * What the slot's tests stand in for: the server's answers for the viewer, by query (and key), and the pieces of the
 * shell the slot sits in. Wired with `vi.mock('<module>', () => import('./slotFakes').then((m) => m.<part>))`.
 */
import React from 'react'
import { vi } from 'vitest'
import type { PlaceNav } from '../../../layouts/placeNavTypes'

export const server = {
  /**
   * By query name, or `name:key` for a keyed read (`getSpace:shop`, `getSpace:yours`, `getProjectByKey:AGX`). A list
   * panel's first page is `getPanelList:<KIND>`, a later one `getPanelList:<KIND>:<cursor>`; Find's,
   * `findInPlace:<KIND>:<text>` (and `:<cursor>` after it).
   */
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  refetch: vi.fn(),
  /** What a query says of its answer: false while only a cached one, read before the panel was drawn, is shown. */
  fetchedAfterMount: true,
}

export function resetServer() {
  server.data = {}
  server.errors = {}
  server.refetch = vi.fn()
  server.fetchedAfterMount = true
}

type Args = { key?: string | null; kind?: string; text?: string; cursor?: string | null }

const nameOf = (q: unknown): string => (typeof q === 'function' ? (q as unknown as { opName: string }).opName : q as string)

const keyOf = (q: string, raw: unknown) => {
  const args = (raw && typeof raw === 'object' ? raw : {}) as Args
  if ('key' in args) return `${q}:${args.key ?? 'yours'}`
  if (q === 'getPanelList') return [q, args.kind, args.cursor].filter(Boolean).join(':')
  if (q === 'findInPlace') return [q, args.kind, args.text, args.cursor].filter(Boolean).join(':')
  return q
}

/** A read the panel also calls on its own, for a later page: answered from `server`, by the same keys. */
function callable(name: string) {
  return Object.assign(vi.fn(async (args: unknown) => {
    const key = keyOf(name, args)
    if (server.errors[key]) throw server.errors[key]
    if (server.data[key] === undefined) return new Promise(() => {})
    return server.data[key]
  }), { opName: name })
}

export const operations = {
  getProjects: 'getProjects',
  getAgents: 'getAgents',
  getPins: 'getPins',
  getProjectSpaces: 'getProjectSpaces',
  getProjectByKey: 'getProjectByKey',
  getMyPersonalProject: 'getMyPersonalProject',
  getSpace: 'getSpace',
  getSpaces: 'getSpaces',
  getOrgIdentity: 'getOrgIdentity',
  getUserSettings: 'getUserSettings',
  getFeatures: 'getFeatures',
  getDemoInfo: 'getDemoInfo',
  getPanelList: callable('getPanelList'),
  findInPlace: callable('findInPlace'),
  getMyTaskList: 'getMyTaskList',
  pinItem: 'pinItem',
  unpinItem: 'unpinItem',
  useAction: () => vi.fn(),
  useQuery: (q: unknown, args?: unknown, options?: { enabled?: boolean }) => {
    if (options?.enabled === false) return { data: undefined, error: null, isLoading: false, refetch: server.refetch }
    const key = keyOf(nameOf(q), args)
    const error = server.errors[key] ?? null
    return {
      data: server.data[key], error, isLoading: server.data[key] === undefined && !error, refetch: server.refetch,
      isFetchedAfterMount: server.fetchedAfterMount && server.data[key] !== undefined,
    }
  },
}

export const pinButton = {
  PinButton: ({ kind, itemId, says }: { kind: string; itemId: string; says?: { pin: string } }) => (
    <button type="button" aria-label={says?.pin ?? 'Pin'} data-testid="pin" data-kind={kind} data-id={itemId} />
  ),
}

export const newProjectDialog = {
  NewProjectDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="New project" /> : null),
}

/** A forbidding answer, as hq gives for a place the viewer cannot see. */
export const notFound = Object.assign(new Error('Not found'), { statusCode: 404 })
/** A read that failed, as when HQ did not answer. */
export const failed = Object.assign(new Error(''), { statusCode: 500 })

export const project: PlaceNav = {
  kind: 'project',
  id: 'p1',
  name: 'Agenthix',
  homePath: '/projects/AGX',
  avatarUrl: null,
  current: 'boards',
  sections: [
    { id: 'overview', label: 'Overview', href: '/projects/AGX', group: null },
    { id: 'tasks', label: 'Tasks', count: '3', href: '/projects/AGX?tool=tasks', group: 'Work' },
    { id: 'boards', label: 'Boards', href: '/projects/AGX?tool=boards', group: 'Work' },
  ],
}

export const agent: PlaceNav = {
  kind: 'agent', id: 'a1', name: 'Kernel', homePath: '/agents/kernel', avatarUrl: null, current: 'overview',
  sections: [{ id: 'overview', label: 'Overview', href: '/agents/kernel', group: null }],
}

export const shopView = { id: 's1', key: 'shop', name: 'Shop', kind: 'TEAM', sections: ['overview', 'projects', 'people', 'settings'] }
export const yourView = { id: 's0', key: 'person-u1', name: 'Dana', kind: 'PERSON', sections: ['overview', 'projects', 'settings'] }

/** Your space's one menu, as its own page would hand it (the person's place, read elsewhere): `yourSpaceMenu`. */
export const yourSpaceMenu = {
  useYourSpaceNav: (section: string): PlaceNav => ({
    kind: 'space', id: null, name: 'Your space', homePath: '/space', avatarUrl: null, current: section,
    sections: [
      { id: 'overview', label: 'Overview', href: '/space', group: null },
      { id: 'conversations', label: 'Conversations', href: '/space?tool=conversations', group: null },
      { id: 'projects', label: 'Projects', href: '/space/projects', group: null },
      { id: 'files', label: 'Files', href: '/space?tool=files', group: 'Files' },
      { id: 'settings', label: 'Settings', href: '/space?tool=settings', group: 'Your space' },
    ],
  }),
}
