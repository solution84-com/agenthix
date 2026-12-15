/**
 * Boards for the Boards list panel (navigation, places.md §4, L12): a project's saved boards, by their row's id, and
 * its two built-in boards (Task state, Execution), which have no row. A built-in board is named `<projectId>:<key>`,
 * the project's id and the key its address already uses (`?tool=boards&board=state`), so it is one item everywhere: in
 * Recent, in a pin and in Find. A board may be opened while the viewer sees its project's tasks; Boards lists those of the
 * projects they were added to (`panelTasksFilter`). The execution board shows only what agents do, so each of these asks
 * for the project's work besides.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { entitledProjectsFilter, projectsWithWork } from '../../projects/membership'
import { taskProjectsFilter } from '../../projects/taskAccess'
import { showsOnlyWork } from '../../projects/boardCardService'
import { BUILT_IN_BOARDS } from '../../projects/boardViewRules'
import { builtInBoardId, readBuiltInBoardId } from './builtInBoards'
import { panelTasksFilter } from '../panelScope'
import { projectLabel } from './placeLabel'
import { findInRows, placeBase, type ListedItem, type PlaceSource } from './listedItem'

type BoardProject = { id: string; key: string; name: string; personalSpace: boolean }
const PROJECT_SELECT = { id: true, key: true, name: true, personalSpace: true } as const

/** The most saved boards one Find reads before it orders them with the built-in ones. */
export const BOARD_FIND_SCAN = 2000

/**
 * A board as its page keeps it: its project's Boards tool at that board, under `/space` for Your space's own project.
 * Never the board's own address (`/projects/K/boards/b`), which redirects there: a redirect is a second navigation,
 * which the panel slot would follow away from the panel the board was chosen in.
 */
const boardHref = (p: BoardProject, board: string) => `${placeBase(p)}?tool=boards&board=${encodeURIComponent(board)}`
const inProject = (p: BoardProject) => ({ projectKey: p.key, projectName: projectLabel(p) })

export function builtInItem(p: BoardProject, board: (typeof BUILT_IN_BOARDS)[number]): ListedItem {
  return { id: builtInBoardId(p.id, board.key), name: board.name, href: boardHref(p, board.key), ...inProject(p) }
}

async function savedBoards(where: Prisma.BoardWhereInput, opts: { take?: number } = {}): Promise<ListedItem[]> {
  const rows = await prisma.board.findMany({
    where, ...opts, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, project: { select: PROJECT_SELECT } },
  })
  return rows.map(b => ({ id: b.id, name: b.name, href: boardHref(b.project, b.id), ...inProject(b.project) }))
}

/** Saved boards but those of the execution state in a project whose work the viewer doesn't read. */
const notItsWork = (viewerId: string): Prisma.BoardWhereInput => ({ OR: [{ view: { not: 'EXECUTION' } }, { project: entitledProjectsFilter(viewerId) }] })

/** Of `ids`, the boards the rule `projects` allows, saved and built-in alike. */
async function boardsIn(viewerId: string, ids: string[], projects: Prisma.ProjectWhereInput): Promise<Map<string, ListedItem>> {
  if (ids.length === 0) return new Map()
  const builtIn = ids.flatMap(id => { const b = readBuiltInBoardId(id); return b ? [b] : [] })
  const saved = ids.filter(id => readBuiltInBoardId(id) === null)
  const [rows, owners] = await Promise.all([
    saved.length ? savedBoards({ AND: [{ id: { in: saved } }, { project: projects }, notItsWork(viewerId)] }) : Promise.resolve<ListedItem[]>([]),
    builtIn.length
      ? prisma.project.findMany({ where: { AND: [{ id: { in: [...new Set(builtIn.map(b => b.projectId))] } }, projects] }, select: PROJECT_SELECT })
      : Promise.resolve<BoardProject[]>([]),
  ])
  const owner = new Map<string, BoardProject>(owners.map((p: BoardProject) => [p.id, p]))
  const withWork = await projectsWithWork([...owner.keys()], viewerId)
  const built = builtIn.flatMap(b => (owner.has(b.projectId) && (withWork.has(b.projectId) || !showsOnlyWork(b.board)) ? [builtInItem(owner.get(b.projectId)!, b.board)] : []))
  return new Map([...rows, ...built].map(i => [i.id, i]))
}

export const boardSource: PlaceSource = {
  pinsBy: 'see',
  see: (viewerId, ids) => boardsIn(viewerId, ids, taskProjectsFilter(viewerId)),
  listed: async (viewerId, ids) => ({ items: await boardsIn(viewerId, ids, panelTasksFilter(viewerId)), unanswered: [] }),
  find: async (viewerId, text, after, limit) => {
    const needle = text.toLocaleLowerCase()
    const matching = BUILT_IN_BOARDS.filter(b => b.name.toLocaleLowerCase().includes(needle))
    const [saved, projects] = await Promise.all([
      savedBoards({ AND: [{ name: { contains: text, mode: 'insensitive' } }, { project: panelTasksFilter(viewerId) }, notItsWork(viewerId)] }, { take: BOARD_FIND_SCAN }),
      matching.length ? prisma.project.findMany({ where: panelTasksFilter(viewerId), select: PROJECT_SELECT }) : [],
    ])
    const withWork = await projectsWithWork(projects.map(p => p.id), viewerId)
    const built = projects.flatMap(p => matching.filter(b => withWork.has(p.id) || !showsOnlyWork(b)).map(b => builtInItem(p, b)))
    return { items: findInRows([...saved, ...built], text, after, limit), unanswered: [] }
  },
}
