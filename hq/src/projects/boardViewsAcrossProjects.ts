/**
 * Boards, the rail's place (spec D20, the rail design's Boards): every board of every project the person was added to,
 * grouped by project in name order, each project's two built-in boards first, then its saved ones, as the project's
 * own Boards list reads them. A role in it is the gate and nothing else: an organisation admin
 * sees the same boards, not every project's, and nobody every project open to them.
 */
import { prisma } from 'wasp/server'
import { projectsWithWork } from './membership'
import { addedToProjectsFilter } from './taskAccess'
import type { BoardChoice } from './boardChoices'
import { isYourSpace } from './personalProject'
import { sprintTitle } from './sprintSeries'
import { listBoards, withFilterParents, type ListedBoard } from './boardListService'

export type ProjectBoards = {
  project: { id: string; name: string; key: string; isPersonal: boolean }
  boards: ListedBoard[]
  /** What its saved boards' filters name, as the project's own page names them: agents on it, types in use, its sprints. */
  names: { agents: BoardChoice[]; types: BoardChoice[]; sprints: BoardChoice[] }
}

type Filter = ListedBoard['filter']
const sprintIdOf = (f: Filter) => (f.sprint && 'sprintId' in f.sprint ? f.sprint.sprintId : null)
const named = (filters: readonly Filter[], id: (f: Filter) => string | null | undefined): string[] => [...new Set(filters.flatMap(f => id(f) ?? []))]

/** One read of each kind for every project, and only of what a filter names. */
async function filterNames(projects: readonly { project: { id: string }; boards: ListedBoard[] }[]): Promise<(projectId: string) => ProjectBoards['names']> {
  const projectId = { in: projects.map(p => p.project.id) }
  const filters = projects.flatMap(p => p.boards.map(b => b.filter))
  const [agents, types, sprints] = await Promise.all([
    prisma.projectAgent.findMany({ where: { projectId, agentId: { in: named(filters, f => f.agentId) } }, select: { projectId: true, agent: { select: { id: true, name: true } } } }),
    prisma.taskType.findMany({ where: { OR: [{ projectId }, { projectId: null }], archivedAt: null, id: { in: named(filters, f => f.typeId) } }, select: { projectId: true, id: true, name: true } }),
    prisma.sprint.findMany({ where: { projectId, id: { in: named(filters, sprintIdOf) } }, select: { projectId: true, id: true, number: true, name: true } }),
  ])
  return id => ({
    agents: agents.filter(a => a.projectId === id).map(a => a.agent),
    types: types.filter(t => t.projectId === id || t.projectId === null).map(t => ({ id: t.id, name: t.name })),
    sprints: sprints.filter(s => s.projectId === id).map(s => ({ id: s.id, name: sprintTitle(s) })),
  })
}

export async function readBoardViewsAcrossProjects(userId: string): Promise<ProjectBoards[]> {
  const projects = await prisma.project.findMany({
    where: addedToProjectsFilter(userId),
    select: { id: true, name: true, key: true, personalOwnerId: true, personalSpace: true },
    orderBy: { name: 'asc' },
  })
  const withWork = await projectsWithWork(projects.map(p => p.id), userId)
  const listed = await Promise.all(projects.map(async p => ({
    project: { id: p.id, name: p.name, key: p.key, isPersonal: isYourSpace(p) },
    boards: await withFilterParents(await listBoards(p.id, withWork.has(p.id)), userId),
  })))
  const namesOf = await filterNames(listed)
  return listed.map(p => ({ ...p, names: namesOf(p.project.id) }))
}
