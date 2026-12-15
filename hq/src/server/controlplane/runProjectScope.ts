import type { Prisma } from '@prisma/client'
import { entitledProjectsFilter, projectsWithWork } from '../../projects/membership'
import { addedToProjectsFilter } from '../../projects/taskAccess'
import type { CallerContext } from './types'
import { actingPerson, confinedProjectId, reachesOwnSpace } from './runPerson'
import { prisma } from 'wasp/server'
import { collectingPlaces, narrowedToCut, noteProjectRead, noteTasksRead } from '../../conversations/placesRead'
import { aloneInConversation } from '../../conversations/members/standing'

/**
 * The projects a caller may see: those its person is entitled to (ADR-0062),
 * and of those, only what its boundary reaches (adr-0101) — a run in a project
 * that project alone, a chat in its person's own storage all of them, and a
 * conversation's turn likewise by its place. A person's connection is narrowed to its own project list when it has one
 * (adr-0090). A run on behalf of no one is refused.
 */
export async function projectsVisibleToRun(ctx: CallerContext, what: string): Promise<Prisma.ProjectWhereInput> {
  // A turn's call cut to its part lists only the projects every reader of that part can access.
  const visible: Prisma.ProjectWhereInput = narrowedToCut(await visibleProjects(ctx, what))
  // A turn's tool call that lists across projects may read any of them: its reply carries them all
  // (conversations/placesRead.ts), as the call cannot say which rows it used.
  if (collectingPlaces()) {
    for (const { id } of await prisma.project.findMany({ where: visible, select: { id: true } })) noteProjectRead(id)
  }
  return visible
}

/**
 * The same for a list that names projects and says nothing of their work (list_projects): for a person's connection or a
 * run in their own space, and a turn there while nobody else is in the conversation, those they were added to in any
 * role. `seesWork` tells the rows apart, and which place of each a turn's reply is drawn from.
 */
export async function projectsListedToRun(ctx: CallerContext, what: string): Promise<{ where: Prisma.ProjectWhereInput; seesWork: (projectIds: string[]) => Promise<Set<string>> }> {
  const { userId } = await actingPerson(ctx, what)
  const seesWork = (ids: string[]) => projectsWithWork(ids, userId)
  if (ctx.kind === 'turn' && reachesOwnSpace(ctx) && (await aloneInConversation(ctx.turn.conversationId, userId))) {
    const where = addedToProjectsFilter(userId)
    const ids = (await prisma.project.findMany({ where, select: { id: true } })).map(p => p.id)
    const worked = await seesWork(ids)
    for (const id of ids) (worked.has(id) ? noteProjectRead : noteTasksRead)(id)
    return { where: { id: { in: ids } }, seesWork: async asked => new Set(asked.filter(id => worked.has(id))) }
  }
  if (ctx.kind !== 'connection' && !(ctx.kind === 'run' && reachesOwnSpace(ctx))) return { where: await projectsVisibleToRun(ctx, what), seesWork }
  const limited = ctx.kind === 'connection' ? ctx.connection.projectIds : null
  return { where: { AND: [addedToProjectsFilter(userId), ...(limited === null ? [] : [{ id: { in: [...limited] } }])] }, seesWork }
}

async function visibleProjects(ctx: CallerContext, what: string): Promise<Prisma.ProjectWhereInput> {
  if (ctx.kind === 'connection') {
    const { userId, projectIds } = ctx.connection
    if (projectIds === null) return entitledProjectsFilter(userId)
    return { AND: [entitledProjectsFilter(userId), { id: { in: [...projectIds] } }] }
  }
  const { userId } = await actingPerson(ctx, what)
  if (reachesOwnSpace(ctx)) return entitledProjectsFilter(userId)
  // A malformed token naming no project matches nothing rather than everything.
  return { AND: [entitledProjectsFilter(userId), { id: confinedProjectId(ctx) ?? { in: [] } }] }
}
