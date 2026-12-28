/**
 * A project's Overview (roadmap.md RD13 to RD18; Home and Questions spec, Home and a project's overview): its milestones, the tasks
 * whose runs need someone, and Now and Next. Who doesn't see the project's work is told of its tasks and of nothing that
 * runs, failed or waits: no query for that is made for them. Its questions are read apart (questions/operations.ts).
 */
import { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'
import { TASK_STATES, type TaskState } from '@agenthix/core'
import { requireTasksReader } from '../taskAccess'
import { readNeeds, type NeedRow } from '../work/needs'
import { dayFrom, readWork, type Work } from '../work/workRead'
import type { MilestoneActivityDetail } from './milestoneActivity'
import type { Split } from './progress'
import { milestonesOfProject } from './roadmapRead'
import type { RoadmapSection } from './roadmapTypes'
import { readerOf, userOf } from './subtasks'

type Ctx = { user?: { id: string } | null }

/** How many milestones each group shows. */
export const OVERVIEW_MILESTONES = 3

/** `movedFrom`: its date before it last moved, `YYYY-MM-DD` (H5); null when it never did, or its project isn't one they can open. */
export type OverviewMilestone = Pick<RoadmapSection, 'milestone' | 'total' | 'unseen'> & { split: Split; movedFrom: string | null }

export type ProjectOverviewAnswer = {
  /** This project's own, then the others its tasks are in: each next first, the soonest few (RD13). */
  milestones: { ours: OverviewMilestone[]; others: OverviewMilestone[] }
  /** The tasks whose runs need someone, the reader's own first; none to who doesn't see the work. */
  needs: NeedRow[]
  /** The project's tasks by state, and all of them. */
  counts: Record<TaskState, number> & { total: number }
  work: Work
}

/** Each milestone's date before its last move. First dated, or its date taken away since, is no move. */
export async function movedFrom(ids: string[]): Promise<Map<string, string>> {
  const edits = ids.length === 0 ? [] : await prisma.milestoneActivity.findMany({
    where: { milestoneId: { in: ids }, kind: 'EDITED', detail: { path: ['date'], not: Prisma.AnyNull } }, orderBy: { createdAt: 'desc' }, distinct: ['milestoneId'], select: { milestoneId: true, detail: true },
  })
  return new Map(edits.flatMap((e): [string, string][] => {
    const date = (e.detail as MilestoneActivityDetail).date
    return date?.from && date.to ? [[e.milestoneId, date.from]] : []
  }))
}

/** `today` and `since`: the reader's day and when it began, as their browser says; else the server's, in UTC. */
export const getProjectOverview = async (args: { projectId: string; today?: string; since?: string }, context: Ctx): Promise<ProjectOverviewAnswer> => {
  const me = userOf(context)
  const { projectId } = args
  const { seesWork, mayChooseOwner } = await requireTasksReader(projectId, me)
  const reader = await readerOf(me)
  const project = reader.projects.get(projectId)!
  const [{ sections }, states, needs, work] = await Promise.all([
    milestonesOfProject(reader, projectId),
    prisma.task.groupBy({ by: ['state'], where: { projectId, archived: false }, _count: { _all: true } }),
    seesWork ? readNeeds([project], me, new Set(mayChooseOwner ? [projectId] : [])) : [],
    readWork({ me, sees: reader.sees, projects: [project], work: new Set(seesWork ? [projectId] : []) }, dayFrom(args), { undated: true }),
  ])
  const counts = { ...Object.fromEntries(TASK_STATES.map(s => [s, states.find(x => x.state === s)?._count._all ?? 0])) as Record<TaskState, number>, total: states.reduce((n, s) => n + s._count._all, 0) }
  const soonest = (ours: boolean) => sections.filter(s => (s.projectId === projectId) === ours).slice(0, OVERVIEW_MILESTONES)
    .map(({ milestone, section: s }): OverviewMilestone => ({ milestone, total: s.total, split: s.split!, unseen: s.unseen, movedFrom: null }))
  const [ours, others] = [soonest(true), soonest(false)]
  const moved = await movedFrom([...ours, ...others].flatMap(m => (m.milestone.id ? [m.milestone.id] : [])))
  const withMove = (m: OverviewMilestone) => ({ ...m, movedFrom: (m.milestone.id && moved.get(m.milestone.id)) || null })
  return { milestones: { ours: ours.map(withMove), others: others.map(withMove) }, needs, counts, work }
}
