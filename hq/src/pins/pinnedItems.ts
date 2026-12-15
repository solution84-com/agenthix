/**
 * What a person's pins point at, resolved under the same visibility rule as
 * everything else they read (spec §6.4): a project or board (a saved one, or a built-in one as
 * `<projectId>:<key>`) only while they see its project's tasks (the execution board, its work), an agent while it exists (agents are the
 * organisation's), a team space while it is one they may see listed (Your space is
 * always pinned, so it is never a pin); a task, artefact, workspace, routine or Workroom by the rule its place's
 * list panel opens it by (navigation, places.md L12). A pin whose item they cannot see is kept
 * and left out, so it comes back if their access does.
 */
import { HttpError, prisma } from 'wasp/server'
import { taskProjectsFilter } from '../projects/taskAccess'
import { viewableSpaces } from '../spaces/spaceView'
import type { ListPlaceKind } from '@agenthix/core'
import { boardSource } from '../navigation/lists/boardSource'
import { readBuiltInBoardId } from '../navigation/lists/builtInBoards'
import type { PinKindName, PinnedItem } from './pinTypes'

type Resolved = Omit<PinnedItem, 'id' | 'kind'>

async function visibleProjects(ids: string[], userId: string): Promise<Map<string, Resolved>> {
  if (ids.length === 0) return new Map()
  const rows = await prisma.project.findMany({
    where: { AND: [{ id: { in: ids } }, taskProjectsFilter(userId)] },
    select: { id: true, name: true, key: true },
  })
  return new Map(rows.map((p) => [p.id, { itemId: p.id, name: p.name, href: `/projects/${p.key}`, avatarUrl: null }]))
}

async function visibleAgents(ids: string[]): Promise<Map<string, Resolved>> {
  if (ids.length === 0) return new Map()
  const rows = await prisma.agent.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, handle: true, avatarUrl: true },
  })
  return new Map(rows.map((a) => [a.id, { itemId: a.id, name: a.name, href: `/agents/${a.handle}`, avatarUrl: a.avatarUrl }]))
}

async function visibleSpaces(ids: string[], userId: string): Promise<Map<string, Resolved>> {
  if (ids.length === 0) return new Map()
  const rows = await prisma.space.findMany({
    where: { AND: [{ id: { in: ids } }, viewableSpaces(userId), { kind: 'TEAM' }] },
    select: { id: true, name: true, key: true },
  })
  return new Map(rows.map((s) => [s.id, { itemId: s.id, name: s.name, href: `/spaces/${encodeURIComponent(s.key)}`, avatarUrl: null }]))
}

/**
 * A pinned board's link, as `getPins` has always sent it to every client: the board's own address
 * (`/projects/K/boards/b`, kept for links), never the panel's form of it, so no client sees the link change.
 */
function boardLink(id: string, item: { projectKey: string | null }): string {
  return `/projects/${item.projectKey}/boards/${readBuiltInBoardId(id)?.board.key ?? id}`
}

/** A kind a place's list panel lists, resolved by that place's own rule for opening an item. */
async function visibleInPlace(kind: ListPlaceKind, ids: string[], userId: string): Promise<Map<string, Resolved>> {
  if (ids.length === 0) return new Map()
  // The other places' sources are loaded when first needed: they reach the sites (workspaces), which most pin reads
  // never ask. A board's is hq's own.
  const source = kind === 'BOARD' ? boardSource : (await import('../navigation/lists/panelList')).SOURCES[kind]
  const seen = await source.see(userId, ids)
  return new Map([...seen].map(([id, item]) => [id, { itemId: id, name: item.name, href: kind === 'BOARD' ? boardLink(id, item) : item.href, avatarUrl: null }]))
}

async function visibleItems(kind: PinKindName, ids: string[], userId: string): Promise<Map<string, Resolved>> {
  switch (kind) {
    case 'PROJECT': return visibleProjects(ids, userId)
    case 'SPACE': return visibleSpaces(ids, userId)
    case 'AGENT': return visibleAgents(ids)
    case 'BOARD': case 'TASK': case 'ARTEFACT': case 'WORKSPACE': case 'ROUTINE': case 'WORKROOM': return visibleInPlace(kind, ids, userId)
    default: {
      const unknown: never = kind
      throw new Error(`No rule for a pin of kind ${String(unknown)}`)
    }
  }
}

/**
 * The person's pins in their order, each resolved, leaving out what they cannot see. A workspace pin is asked of the
 * site that holds it, one call each; one on a site that does not answer is left out.
 */
export async function visiblePinnedItems(userId: string): Promise<PinnedItem[]> {
  const pins = await prisma.pin.findMany({
    where: { userId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, kind: true, itemId: true },
  })
  const kinds = [...new Set(pins.map((p) => p.kind))]
  const resolved = await Promise.all(kinds.map((kind) => visibleItems(kind, pins.filter((p) => p.kind === kind).map((p) => p.itemId), userId)))
  const byKind = new Map(kinds.map((kind, i) => [kind, resolved[i]!]))

  const items: PinnedItem[] = []
  for (const pin of pins) {
    const item = byKind.get(pin.kind)?.get(pin.itemId)
    if (item) items.push({ id: pin.id, kind: pin.kind, ...item })
  }
  return items
}

/** Refuses an item the person cannot see exactly as one that does not exist. */
export async function requireVisibleItem(kind: PinKindName, itemId: string, userId: string): Promise<void> {
  const found = await visibleItems(kind, [itemId], userId)
  if (!found.has(itemId)) throw new HttpError(404, 'Not found')
}
