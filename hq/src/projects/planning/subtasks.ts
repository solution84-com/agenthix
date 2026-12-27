/**
 * A task's Progress and Subtasks (tasks.md T6, T7), and who added what is out of sight beneath it (access.md A16). The
 * total is the same for everyone who sees the task; the rows are those the reader sees.
 */
import { HttpError } from 'wasp/server'
import type { TaskMilestonePointer } from '@agenthix/core'
import { mayPlanInProject, requireSeesTask } from '../taskAccess'
import { addedOutOfSight, type AddedBy, type AddedByTasks } from './addedOutOfSight'
import { planCards, type PlanCard, type Reader } from './planCards'
import { projectsPlannedBy, projectsSeenBy, readPlanOf, seesOf } from './planRead'
import { milestonePointers } from './pointers'
import { beneath, isPlanned, milestoneOf, operationalOf, outOfSightBeneath, progressByState, riskOf, unseenOf, type Progress } from './progress'
import { waitsForPeople, type TaskWaitsFor } from '../../questions/waiting'
import { rowsWaitedFor } from './waitsFor'

type Ctx = { user?: { id: string } | null }

export function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export async function readerOf(userId: string): Promise<Reader> {
  const [projects, plans] = await Promise.all([projectsSeenBy(userId), projectsPlannedBy(userId)])
  return { projects, sees: seesOf(projects), plans }
}

export type SubtaskRow = PlanCard & {
  /** Whether the reader may take it off this task: they plan its project, or this task's. */
  mayTakeOff: boolean
  /** The keys of the other subtasks here that it, or something under it, waits for (T22a). */
  waitsFor: string[]
  /** Whom it waits for an answer from; null for nobody. */
  waitsForPeople: TaskWaitsFor | null
}

export type TaskSubtasks = {
  progress: Progress
  /** How many of the total are in projects the reader can't see. */
  unseen: number
  /** Why the task itself is at risk; null when it isn't. */
  atRisk: string | null
  milestone: TaskMilestonePointer | null
  /** Whether it is operational, by itself or from above. */
  operational: boolean
  /** Whose milestone it takes, or from whom it is operational, when it has neither of its own: the key where the reader can open it, else null. */
  milestoneFrom: { key: string | null } | null
  subtasks: SubtaskRow[]
}

export const getSubtasks = async ({ taskId }: { taskId: string }, context: Ctx): Promise<TaskSubtasks> => {
  const me = userOf(context)
  const projectId = await requireSeesTask(taskId, me)
  const [plan, reader] = await Promise.all([readPlanOf([taskId]), readerOf(me)])
  const direct = (plan.children.get(taskId) ?? []).filter(t => t.id !== taskId && isPlanned(t) && reader.sees.has(t.projectId))
  const due = milestoneOf(plan, taskId), operational = operationalOf(plan, taskId), holds = due ?? operational
  const [cards, pointers, waits, people] = await Promise.all([
    planCards(plan, direct.map(t => t.id), reader), milestonePointers(due ? [due.milestone.id] : [], me), rowsWaitedFor(plan, direct.map(t => t.id), reader.sees), waitsForPeople(direct.map(t => t.id), me),
  ])
  const holder = holds && holds.holder.id !== taskId ? holds.holder : null
  const holderProject = holder && reader.projects.get(holder.projectId)
  return {
    progress: progressByState(plan, taskId, reader.sees), unseen: unseenOf(beneath(plan, taskId), reader.sees), atRisk: riskOf(plan, taskId, reader.sees),
    milestone: due ? pointers.get(due.milestone.id) ?? null : null, operational: operational !== null,
    milestoneFrom: holder ? { key: holderProject ? `${holderProject.key}-${holder.number}` : null } : null,
    // In the order they were made, so a new one comes last and none moves as it changes.
    subtasks: [...cards.values()].map(card => ({
      ...card, mayTakeOff: card.mayPlan || reader.plans.has(projectId), waitsFor: (waits.get(card.id) ?? []).flatMap(id => cards.get(id)?.key ?? []), waitsForPeople: people.get(card.id) ?? null,
    })),
  }
}

/** Who added what `readerId` can't see beneath a task, with the tasks right under it each of them added: for hq alone. */
export async function subtasksOutOfSight(taskId: string, readerId: string): Promise<AddedByTasks[]> {
  const [plan, projects] = await Promise.all([readPlanOf([taskId]), projectsSeenBy(readerId)])
  return addedOutOfSight(outOfSightBeneath(plan, taskId, seesOf(projects)), 'parentId')
}

/** What the number out of sight opens. `removable`: whether some of it was put right here, so it can be taken off here. */
export type OutOfSightAnswer = { addedBy: (AddedBy & { removable: boolean })[]; mayRemove: boolean }

export function outOfSightAnswer(added: readonly AddedByTasks[], mayRemove: boolean): OutOfSightAnswer {
  return { addedBy: added.map(({ taskIds, ...by }) => ({ ...by, removable: taskIds.length > 0 })), mayRemove }
}

export const getSubtasksOutOfSight = async ({ taskId }: { taskId: string }, context: Ctx): Promise<OutOfSightAnswer> => {
  const me = userOf(context)
  const projectId = await requireSeesTask(taskId, me)
  return outOfSightAnswer(await subtasksOutOfSight(taskId, me), await mayPlanInProject(projectId, me))
}
