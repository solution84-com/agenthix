/**
 * What a board's Columns menu and filters choose from (spec D3, B5, the board design's Columns menu and filters): the
 * project's types and the organisation's, with their columns (and each state's default column, where a drop on a state
 * lands), its custom fields with their options, its tasks' parents, the agents on it, and its sprints (the current one, the next ones, the past).
 * Archived types and fields are left out: a board is not made of them. Access is the caller's to check; this only reads.
 */
import { prisma } from 'wasp/server'
import type { CustomFieldView, TaskTypeView } from '@agenthix/core'
import { taskPointers } from './planning/pointers'
import { listCustomFields } from './fieldService'
import { listTaskTypes } from './taskTypeService'
import { listOrgTaskTypes } from './orgTaskTypes'
import { seriesOf } from './projectSprintService'
import { seriesParts, sprintTitle } from './sprintSeries'

export type BoardChoice = { id: string; name: string }

export type BoardChoices = {
  types: TaskTypeView[]
  fields: CustomFieldView[]
  /** What its tasks may be filtered by as their parent, of those the reader can open: "WEB-20 · Launch pages". */
  parents: Array<BoardChoice & { key: string }>
  agents: BoardChoice[]
  /** `noneInProgress`: the project has sprints and none is in progress, so a board of the current one shows none. */
  sprints: { current: BoardChoice | null; upcoming: BoardChoice[]; past: BoardChoice[]; noneInProgress?: boolean }
}

const choice = (s: { id: string; number: number; name: string | null }): BoardChoice => ({ id: s.id, name: sprintTitle(s) })

/**
 * The parents a project's tasks have, and its epics and initiatives, which are made to have some: each that the reader
 * can open, by key.
 */
async function parentsToChoose(projectId: string, readerId: string): Promise<BoardChoices['parents']> {
  const [pointing, made] = await Promise.all([
    prisma.task.findMany({ where: { projectId, archived: false, parentId: { not: null } }, select: { parentId: true }, distinct: ['parentId'] }),
    prisma.task.findMany({ where: { projectId, archived: false, type: { kind: { in: ['EPIC', 'INITIATIVE'] } } }, select: { id: true } }),
  ])
  const shown = await taskPointers([...made.map(t => t.id), ...pointing.map(t => t.parentId)], readerId)
  const open = [...shown.values()].flatMap(p => (p.id && p.key ? [{ id: p.id, key: p.key, name: p.name }] : []))
  return open.sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }))
}

export async function readBoardChoices(projectId: string, readerId: string): Promise<BoardChoices> {
  const [own, org, fields, agents, series] = await Promise.all([
    listTaskTypes(projectId),
    listOrgTaskTypes(),
    listCustomFields(projectId),
    prisma.projectAgent.findMany({
      where: { projectId },
      select: { agent: { select: { id: true, name: true } } },
      orderBy: { agent: { name: 'asc' } },
    }),
    seriesOf(prisma, projectId),
  ])
  const parts = seriesParts(series)
  return {
    // The project's own types, then the organisation's, which every project offers.
    types: [...own, ...org].filter(t => !t.archivedAt),
    fields: fields.filter(f => !f.archivedAt),
    parents: await parentsToChoose(projectId, readerId),
    agents: agents.map(a => a.agent),
    sprints: {
      current: parts.current ? choice(parts.current) : null,
      upcoming: parts.upcoming.map(choice),
      past: parts.past.map(choice),
      noneInProgress: series.length > 0 && !parts.current,
    },
  }
}
