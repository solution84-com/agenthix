/**
 * What tasks point to, as one reader is shown it (access.md A14): each one's parent, and what it is due for, which is its
 * own milestone or its nearest ancestor's (records.md RM2). Read once for all the rows of an answer, then handed to what
 * builds each (`taskWire.ts`), so a task's fields can't be built without saying who they are for.
 */
import type { TaskFields, TaskMilestonePointer } from '@agenthix/core'
import { readPlanAbove } from './planRead'
import { milestonePointers, parentsOf, type ParentPointers } from './pointers'
import { milestoneOf, operationalOf } from './progress'
import { productIdsOfTasks } from '../../products/projectProducts'

/** `milestoneId`: its own alone, and only where they can open it. */
export type MilestoneShown = { milestone: TaskMilestonePointer | null; milestoneId: string | null; operational: TaskFields['operational'] }
export type ShownPointers = {
  parents: ParentPointers; milestones: ReadonlyMap<string, MilestoneShown>
  /** Each task's products, by id: its own, which the reader may know as they see the task. */
  products?: ReadonlyMap<string, string[]>
}

export async function milestonesShown(taskIds: readonly string[], readerId: string): Promise<ReadonlyMap<string, MilestoneShown>> {
  if (taskIds.length === 0) return new Map()
  const plan = await readPlanAbove(taskIds)
  const pointers = await milestonePointers(plan.milestones.keys(), readerId)
  return new Map(taskIds.map((id) => {
    const due = milestoneOf(plan, id)
    const milestone = due ? pointers.get(due.milestone.id) ?? null : null
    const operational = operationalOf(plan, id)
    return [id, { operational: operational && (operational.holder.id === id ? 'own' : 'above'), milestone, milestoneId: due?.holder.id === id ? milestone?.id ?? null : null }]
  }))
}

export async function shownPointers(rows: ReadonlyArray<{ id: string; parentId: string | null }>, readerId: string): Promise<ShownPointers> {
  const [parents, milestones, products] = await Promise.all([
    parentsOf(rows, readerId), milestonesShown(rows.map(r => r.id), readerId), productIdsOfTasks(rows.map(r => r.id)),
  ])
  return { parents, milestones, products }
}

const NOT_SAID: MilestoneShown = { milestone: null, milestoneId: null, operational: null }
/** A task's milestone as it is shown; one nobody asked for is never told by its id alone. */
export const milestoneShown = (taskId: string, shown: ShownPointers): MilestoneShown => shown.milestones.get(taskId) ?? NOT_SAID

/** A task's products as its fields carry them: only where they were read. */
export const productsShown = (taskId: string, shown: ShownPointers): { productIds?: string[] } =>
  (shown.products ? { productIds: shown.products.get(taskId) ?? [] } : {})
