/**
 * The places whose items hq holds (navigation, places.md §4, L13; R3): spaces, projects, boards (`boardSource.ts`),
 * Your tasks, routines and Workrooms. Each rule is a `where` the item's own query carries, so nothing the viewer can't see is read, and
 * each is the rule that kind's page reads today:
 * - a project, board or task may be opened while the viewer sees its project's tasks (`taskProjectsFilter`, as a pin
 *   and the task page check), a routine or Workroom while they read its work (`entitledProjectsFilter`);
 * - Projects lists every project the viewer may see listed (`visibleProjectsFilter`, the Projects page's) in a space
 *   they may view, Your space's own project aside; Boards, Routines and Workrooms list those of the projects whose work a list panel may name
 *   (`panelProjectFilter`); Your tasks lists the viewer's own, as the Your tasks page does;
 * - a space is a team space the viewer may view; Your space is never one.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { entitledProjectsFilter, visibleProjectsFilter } from '../../projects/membership'
import { taskProjectsFilter } from '../../projects/taskAccess'
import { DONE_WINDOW_MS } from '../../projects/doneWindow'
import { viewableSpaces } from '../../spaces/spaceView'
import { panelProjectFilter } from '../panelScope'
import { projectLabel } from './placeLabel'
import { mergeLabelled, placeBase, type FindAfter, type ListedItem, type PlaceSource } from './listedItem'
import { boardSource } from './boardSource'

type ProjectRef = { key: string; name: string; personalSpace: boolean }
const PROJECT_REF = { select: { key: true, name: true, personalSpace: true } } as const

const inProject = (p: ProjectRef) => ({ projectKey: p.key, projectName: projectLabel(p) })
const toMap = (items: ListedItem[]) => new Map(items.map(i => [i.id, i]))
const resolved = (items: ListedItem[]) => ({ items: toMap(items), unanswered: [] })

/** Rows whose `field` holds `text`, A to Z by it, past `after`. */
function nameWhere(field: string, text: string, after: FindAfter | null) {
  const holds = { [field]: { contains: text, mode: 'insensitive' } }
  if (!after) return holds
  return { AND: [holds, { OR: [{ [field]: { gt: after.name } }, { [field]: after.name, id: { gt: after.id } }] }] }
}

/**
 * A source from one table: `read` runs its query with a `where` and gives the rows as listed items; `name` is the
 * column Find searches; `see` and `listed` are the two rules.
 */
function heldSource<W>(spec: {
  read: (where: W, opts?: { orderBy: unknown; take: number }) => Promise<ListedItem[]>
  name: string
  see: (viewerId: string) => W
  listed: (viewerId: string) => W
}): PlaceSource {
  const ids = (list: string[]) => ({ id: { in: list } })
  const and = (...parts: unknown[]) => ({ AND: parts }) as W
  return {
    pinsBy: 'see',
    see: async (viewerId, list) => (list.length ? toMap(await spec.read(and(ids(list), spec.see(viewerId)))) : new Map()),
    listed: async (viewerId, list) => resolved(list.length ? await spec.read(and(ids(list), spec.listed(viewerId))) : []),
    find: async (viewerId, text, after, limit) => ({
      items: await spec.read(and(nameWhere(spec.name, text, after), spec.listed(viewerId)), {
        orderBy: [{ [spec.name]: 'asc' }, { id: 'asc' }], take: limit,
      }),
      unanswered: [],
    }),
  }
}

const spaces = heldSource<Prisma.SpaceWhereInput>({
  name: 'name',
  read: async (where, opts) => (await prisma.space.findMany({ where, ...opts as object, select: { id: true, name: true, key: true } }))
    .map(s => ({ id: s.id, name: s.name, href: `/spaces/${encodeURIComponent(s.key)}`, spaceKey: s.key, projectKey: null, projectName: null })),
  see: viewerId => ({ AND: [viewableSpaces(viewerId), { kind: 'TEAM' }] }),
  listed: viewerId => ({ AND: [viewableSpaces(viewerId), { kind: 'TEAM' }] }),
})

const projects = heldSource<Prisma.ProjectWhereInput>({
  name: 'name',
  read: async (where, opts) => (await prisma.project.findMany({ where, ...opts as object, select: { id: true, ...PROJECT_REF.select } }))
    .map(p => ({ id: p.id, name: p.name, href: `/projects/${encodeURIComponent(p.key)}`, ...inProject(p) })),
  // Your space's own project is never one of Projects' items, as in the project switcher: it is Your space, reached
  // from Spaces. It is neither recorded, pinned in this panel, listed nor found.
  see: viewerId => ({ AND: [taskProjectsFilter(viewerId), { personalSpace: false }] }),
  listed: viewerId => ({ AND: [visibleProjectsFilter(viewerId), { space: viewableSpaces(viewerId) }, { personalSpace: false }] }),
})

/** Your tasks: the viewer's own, epics aside, not archived, open or done in the last 30 days (`readYourTasksPanel`). */
export function yourTasksWhere(viewerId: string, now = Date.now()): Prisma.TaskWhereInput {
  return {
    onBehalfOfUserId: viewerId, archived: false, NOT: { type: { is: { kind: 'EPIC' } } },
    project: taskProjectsFilter(viewerId),
    OR: [{ state: { not: 'DONE' } }, { doneAt: { gte: new Date(now - DONE_WINDOW_MS) } }],
  }
}

const tasks = heldSource<Prisma.TaskWhereInput>({
  name: 'title',
  read: async (where, opts) => (await prisma.task.findMany({ where, ...opts as object, select: { id: true, title: true, number: true, project: PROJECT_REF } }))
    .map(t => {
      const taskKey = `${t.project.key}-${t.number}`
      return { id: t.id, name: t.title, href: `/tasks/${encodeURIComponent(taskKey)}`, taskKey, ...inProject(t.project) }
    }),
  see: viewerId => ({ project: taskProjectsFilter(viewerId) }),
  listed: viewerId => yourTasksWhere(viewerId),
})

const routines = heldSource<Prisma.RoutineWhereInput>({
  name: 'title',
  read: async (where, opts) => (await prisma.routine.findMany({ where, ...opts as object, select: { id: true, title: true, project: PROJECT_REF } }))
    .map(r => ({ id: r.id, name: r.title, href: `${placeBase(r.project)}?tool=routines&routine=${encodeURIComponent(r.id)}`, ...inProject(r.project) })),
  see: viewerId => ({ project: entitledProjectsFilter(viewerId) }),
  listed: viewerId => ({ project: panelProjectFilter(viewerId) }),
})

const readWorkrooms = async (where: Prisma.ProjectWhereInput, opts?: { orderBy: unknown; take: number }) =>
  (await prisma.project.findMany({ where, ...opts as object, select: { id: true, ...PROJECT_REF.select } }))
    .map(p => ({ id: p.id, name: projectLabel(p), href: `${placeBase(p)}?tool=${p.personalSpace ? 'runs' : 'workroom'}`, ...inProject(p) }))

const workroomsListed = (viewerId: string): Prisma.ProjectWhereInput => ({
  AND: [
    panelProjectFilter(viewerId), { agents: { some: {} } },
    { OR: [{ personalOwnerId: null }, { personalOwnerId: viewerId, personalSpace: true }] },
  ],
})

/** A Workroom is its project's, by the project's id; a project with no agent has none, and Your space's is its Runs. */
const workroomsHeld = heldSource<Prisma.ProjectWhereInput>({
  name: 'name',
  read: readWorkrooms,
  see: viewerId => ({ AND: [entitledProjectsFilter(viewerId), { agents: { some: {} } }] }),
  listed: workroomsListed,
})

const workrooms: PlaceSource = {
  ...workroomsHeld,
  // Find matches what a row shows: Your space's Workroom by "Your space", never its stored name (L13).
  find: async (viewerId, text, after, limit) => {
    const listed = workroomsListed(viewerId)
    const [named, own] = await Promise.all([
      readWorkrooms({ AND: [nameWhere('name', text, after), listed, { personalSpace: false }] }, {
        orderBy: [{ name: 'asc' }, { id: 'asc' }], take: limit,
      }),
      readWorkrooms({ AND: [listed, { personalSpace: true }] }),
    ])
    return { items: mergeLabelled(named, own, text, after, limit), unanswered: [] }
  },
}

export const HELD_SOURCES = { SPACE: spaces, PROJECT: projects, BOARD: boardSource, TASK: tasks, ROUTINE: routines, WORKROOM: workrooms }
