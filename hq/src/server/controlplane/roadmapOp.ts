/**
 * get_roadmap — control-plane service layer (roadmap.md): the milestones not released yet, next first, with what is in
 * each and how far it is, as the page reads it. A call limited to some projects sees those alone, and the rest as a
 * number. A milestone it can't open is a name and a date; a run in a project is told only that it is elsewhere (access.md
 * A12 to A14).
 */
import { prisma } from 'wasp/server'
import type { PlanCard, Reader } from '../../projects/planning/planCards'
import { roadmapSections, type RoadmapSection } from '../../projects/planning/roadmapRead'
import { readerOf } from '../../projects/planning/subtasks'
import { requireProjectEntitlement } from './authorize'
import { limitOf } from './planBoundary'
import { actingPerson, confinedProjectId, reachesOwnSpace } from './runPerson'
import { projectsListedToRun } from './runProjectScope'
import type { CallerContext } from './types'

/**
 * What the call's person sees, of the projects the call reaches. A conversation's turn marks every project it reads, so
 * one that names a project is answered from that one alone, and one that names none is as list_projects for it.
 */
async function readerForCaller(ctx: CallerContext, projectId: string | null): Promise<Reader> {
  const reader = await readerOf((await actingPerson(ctx, 'get_roadmap')).userId)
  const limit = ctx.kind !== 'turn' ? limitOf(ctx)
    : projectId !== null ? [projectId]
      : (await prisma.project.findMany({ where: (await projectsListedToRun(ctx, 'get_roadmap')).where, select: { id: true } })).map(p => p.id)
  if (limit === null) return reader
  const within = new Set(limit)
  return {
    projects: new Map([...reader.projects].filter(([id]) => within.has(id))),
    sees: new Set([...reader.sees].filter(id => within.has(id))), plans: new Set([...reader.plans].filter(id => within.has(id))),
    staysHere: staysHere(ctx),
  }
}

/** A run in a project is told nothing of another but that it is there (access.md A12). */
const staysHere = (ctx: CallerContext) => ctx.kind === 'run' && !reachesOwnSpace(ctx)

/** What a milestone is called and when it is, or only that it is elsewhere. */
const said = (s: RoadmapSection, ctx: CallerContext): { name?: string; date?: string | null; inAnotherProject?: true } =>
  (!s.milestone.id && staysHere(ctx) ? { inAnotherProject: true } : { name: s.milestone.name, date: s.milestone.date })

const cardForTool = (c: PlanCard) => ({
  taskId: c.id, key: c.key, title: c.title, type: c.type.name, column: c.status, state: c.state, project: c.project.key, due: c.due,
  ...(c.atRisk ? { atRisk: c.atRisk } : {}), ...(c.progress ? { done: c.progress.done, total: c.progress.total } : {}),
})

export async function getRoadmapOp(ctx: CallerContext, args: { projectId?: string }) {
  // A run or a turn in a project is asked for that project's, whether it names it or not.
  const projectId = args.projectId ?? (ctx.kind !== 'connection' && !reachesOwnSpace(ctx) ? confinedProjectId(ctx) : null)
  if (projectId !== null || args.projectId !== undefined) await requireProjectEntitlement(ctx, projectId, 'get_roadmap', 'see tasks')
  const { sections, released } = await roadmapSections(await readerForCaller(ctx, projectId), projectId ?? undefined)
  return {
    milestones: sections.map(s => ({
      ...(s.milestone.id ? { milestoneId: s.milestone.id, key: s.milestone.key, project: s.milestone.project!.key } : {}),
      ...said(s, ctx),
      done: s.progress.done, total: s.progress.total,
      // Of a milestone that is not the reader's to see whole, the count is their own part.
      countIs: s.whole ? 'all of it' : 'your part of it', ...(s.unseen > 0 ? { tasksOutOfSight: s.unseen } : {}),
      tasks: s.cards.map(cardForTool),
    })),
    released, source: 'local',
  }
}
