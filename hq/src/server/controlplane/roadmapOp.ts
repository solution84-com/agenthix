/**
 * get_roadmap — control-plane service layer (roadmap.md): the milestones not released yet, next first, with what is in
 * each and how far it is, as the page reads it. A call limited to some projects is shown the tasks of those alone, and the
 * rest as a number; how far a milestone is never depends on who asks (RD5). One it can't open is a name and a date; a run in
 * a project is told only that it is elsewhere (access.md A12 to A14).
 */
import { prisma } from 'wasp/server'
import type { PlanCard, Reader } from '../../projects/planning/planCards'
import { EVERY_PROJECT } from '../../projects/planning/roadmapFrom'
import { readRoadmap } from '../../projects/planning/roadmapRead'
import { parseRoadmapFilter, productsChosen } from '../../projects/planning/roadmapFilter'
import { allProductNodes } from '../../products/projectProducts'
import { forestOrder } from '../../products/productTree'
import { asControlPlane } from './asControlPlane'
import { ControlPlaneError } from './types'
import type { RoadmapGroup, RoadmapSection } from '../../projects/planning/roadmapTypes'
import { readerOf } from '../../projects/planning/subtasks'
import { requireProjectEntitlement } from './authorize'
import { limitOf } from './planBoundary'
import { actingPerson, confinedProjectId, reachesOwnSpace, staysHere } from './runPerson'
import { projectsListedToRun } from './runProjectScope'
import type { CallerContext } from './types'

/**
 * What the call's person sees, of the projects the call reaches. A conversation's turn marks every project it reads, so
 * one that names a project is answered from that one alone, and one that names none is as list_projects for it.
 */
export async function readerForCaller(ctx: CallerContext, projectId: string | null): Promise<Reader> {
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

/** What a milestone is called and when it is, or only that it is elsewhere. */
const said = (s: RoadmapSection, ctx: CallerContext): { name?: string; date?: string | null; inAnotherProject?: true } =>
  (!s.milestone.id && staysHere(ctx) ? { inAnotherProject: true } : { name: s.milestone.name, date: s.milestone.date })

const cardForTool = (c: PlanCard) => ({
  taskId: c.id, key: c.key, title: c.title, type: c.type.name, column: c.status, state: c.state, project: c.project.key, due: c.due,
  ...(c.atRisk ? { atRisk: c.atRisk } : {}), ...(c.progress ? { done: c.progress.done, total: c.progress.total } : {}),
  ...(c.products.length > 0 ? { products: c.products.map(p => ({ productId: p.id, name: p.name })) } : {}),
})

const milestonesOf = (sections: readonly RoadmapSection[], ctx: CallerContext) => sections.map(s => ({
  ...(s.milestone.id ? { milestoneId: s.milestone.id, key: s.milestone.key, project: s.milestone.project!.key } : {}),
  ...said(s, ctx),
  ...s.total, ...(s.unseen > 0 ? { tasksOutOfSight: s.unseen } : {}),
  tasks: s.cards.map(cardForTool), ...(s.ungrouped.total > 0 ? { ungroupedTasks: s.ungrouped } : {}),
}))

/** Operational work as the page has it: how much, since when, and the few rows; the rest is list_tasks' to give. */
const operationalOf = (groups: readonly RoadmapGroup[]) => {
  const lane = groups.flatMap(g => g.operational ?? [])[0]
  if (!lane) return null
  return { open: lane.open, done: lane.done, oldest: lane.oldest?.toISOString().slice(0, 10) ?? null, tasks: lane.rows.map(t => ({ ...cardForTool(t), operationalSince: t.since.toISOString().slice(0, 10) })) }
}

type RoadmapToolArgs = { projectId?: string; productIds?: string[]; groupBy?: 'date' | 'product' }

export async function getRoadmapOp(ctx: CallerContext, args: RoadmapToolArgs) {
  // A run or a turn in a project is asked for that project's, whether it names it or not.
  const projectId = args.projectId ?? (ctx.kind !== 'connection' && !reachesOwnSpace(ctx) ? confinedProjectId(ctx) : null)
  if (projectId !== null || args.projectId !== undefined) await requireProjectEntitlement(ctx, projectId, 'get_roadmap', 'see tasks')
  const filter = await asControlPlane(async () => parseRoadmapFilter({ productIds: args.productIds }))
  const byProduct = args.groupBy === 'product' && projectId === null
  if (args.groupBy !== undefined && args.groupBy !== 'date' && args.groupBy !== 'product') throw new ControlPlaneError('invalid', 'groupBy is date or product')
  const [products, productOrder] = await Promise.all([productsChosen(filter), allProductNodes().then(forestOrder)])
  const { groups, released } = await readRoadmap({
    reader: await readerForCaller(ctx, projectId), only: projectId ?? undefined, filter, chosen: EVERY_PROJECT, works: new Set(), products, productOrder,
  }, byProduct ? 'product' : 'date')
  const operational = operationalOf(groups)
  if (byProduct) {
    return {
      products: groups.filter(g => g.kind !== 'operational').map(g => ({
        ...(g.product ? { productId: g.product.id, name: g.product.name } : { noProduct: true }),
        milestones: milestonesOf(g.sections, ctx), noMilestone: (g.none?.cards ?? []).map(cardForTool),
      })),
      operational, released, source: 'local',
    }
  }
  return {
    milestones: milestonesOf(groups.flatMap(g => g.sections), ctx),
    operational,
    noMilestone: groups.flatMap(g => g.none?.cards ?? []).map(cardForTool),
    released, source: 'local',
  }
}
