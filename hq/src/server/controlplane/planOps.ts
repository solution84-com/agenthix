/**
 * Milestone operations — control-plane service layer (adr-0098). A milestone is a goal in a project, with a date if it
 * has one, that tasks of any project may be due for; an agent reads and keeps them under the browser's own rule: who
 * sees the project's tasks reads them, who plans it changes them (adr-0101). What is in one in a project the caller
 * doesn't reach is a number (access.md A12, A14). A task's plan, epic and milestone are set through update_task and
 * create_task (taskWriteOps.ts). See taskOps.ts's header for the shared conventions.
 */
import { ControlPlaneError, type CallerContext } from './types'
import { requireProjectEntitlement } from './authorize'
import { asControlPlane } from './asControlPlane'
import { limitOf } from './planBoundary'
import { seesTasks } from '../../projects/taskAccess'
import { actingPerson } from './runPerson'
import { callerActor } from './runOnBehalfOf'
import { listMilestones } from '../../projects/planning/milestoneReads'
import {
  checkedMilestoneFields, createMilestone, deleteMilestone, milestoneNamed, MILESTONE_NOT_FOUND, releaseMilestone, reopenMilestone, updateMilestone, type MilestoneFields,
} from '../../projects/planning/milestones'

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null

/**
 * The milestone's id, from its id or its key, once its caller may change it. One the caller doesn't reach, for its person
 * or for the projects the call is limited to, is as one that is not there (access.md A3); one it reaches and may not
 * change is refused after, as that.
 */
async function plannedMilestone(ctx: CallerContext, words: string, what: string): Promise<string> {
  const { userId } = await actingPerson(ctx, what), limit = limitOf(ctx)
  const reaches = async (projectId: string) => (limit === null || limit.includes(projectId)) && seesTasks(projectId, userId)
  const milestone = await asControlPlane(() => milestoneNamed(words, reaches))
  if (!milestone) throw new ControlPlaneError('not_found', MILESTONE_NOT_FOUND)
  await requireProjectEntitlement(ctx, milestone.projectId, what, 'plan')
  return milestone.id
}

export async function listMilestonesOp(ctx: CallerContext, args: { projectId: string }) {
  const { userId } = await requireProjectEntitlement(ctx, args.projectId, 'list_milestones', 'see tasks')
  // A turn marks the projects it reads, so what is put on it from elsewhere is a number to one.
  const limit = ctx.kind === 'turn' ? [args.projectId] : limitOf(ctx)
  const milestones = await listMilestones(args.projectId, userId, limit === null ? undefined : new Set(limit))
  return {
    milestones: milestones.map(m => ({
      milestoneId: m.id, key: m.key, name: m.name, description: m.description, date: day(m.date), released: m.releasedAt !== null,
      tasks: m.tasks.map(t => ({ taskId: t.id, key: t.key, title: t.title })), tasksOutOfSight: m.unseen,
    })),
    source: 'local',
  }
}

export async function createMilestoneOp(ctx: CallerContext, args: { projectId: string } & MilestoneFields) {
  await requireProjectEntitlement(ctx, args.projectId, 'create_milestone', 'plan')
  const m = await asControlPlane(() => createMilestone(args, callerActor(ctx)))
  return { success: true, milestoneId: m.id, name: m.name, date: day(m.date), source: 'local' }
}

export async function updateMilestoneOp(ctx: CallerContext, args: { milestoneId: string; released?: boolean } & Partial<MilestoneFields>) {
  const milestoneId = await plannedMilestone(ctx, args.milestoneId, 'update_milestone')
  const { name, date, description, released } = args
  const fields = [name, date, description].some(v => v !== undefined)
  if (!fields && released === undefined) throw new ControlPlaneError('invalid', 'Name at least one thing to change. Nothing was changed.')
  const { userId } = await actingPerson(ctx, 'update_milestone'), actor = callerActor(ctx)
  const m = await asControlPlane(async () => {
    // Its fields are checked first, so one refused leaves it released as it was.
    if (fields) checkedMilestoneFields({ name, date, description })
    // Reopened before it is changed, and released after: released, it doesn't change.
    const reopened = released === false ? await reopenMilestone(milestoneId, actor) : null
    const changed = fields ? await updateMilestone({ milestoneId, name, date, description }, actor, { userId }) : reopened
    return released === true ? releaseMilestone(milestoneId, userId, actor) : changed!
  })
  return { success: true, milestoneId: m.id, name: m.name, date: day(m.date), released: m.releasedAt !== null, source: 'local' }
}

export async function deleteMilestoneOp(ctx: CallerContext, args: { milestoneId: string }) {
  const milestoneId = await plannedMilestone(ctx, args.milestoneId, 'delete_milestone')
  await asControlPlane(() => deleteMilestone(milestoneId))
  return { success: true, milestoneId, source: 'local' }
}
