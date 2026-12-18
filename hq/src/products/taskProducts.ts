/**
 * Changing the products a task names (rule 7): all of them at once, each its project names or one under it. A task's
 * products are its own, never taken from its parent (adr-0233). No auth here: each door checks who may plan the task.
 */
import { HttpError, prisma } from 'wasp/server'
import { notifyProjectBoards } from '../projects/boardNotify'
import { recordTaskActivity, type TaskActor } from '../projects/taskActivity'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { checkedTaskProducts, holdProjectProducts, writeTaskProducts } from './projectProducts'

/** `productIds` unchecked: undefined changes nothing. Answers the products it names now, or undefined when unchanged. */
export async function setTaskProducts(taskId: string, productIds: unknown, actor?: TaskActor): Promise<string[] | undefined> {
  if (productIds === undefined) return undefined
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true, products: { select: { productId: true } } } })
  if (!task) throw new HttpError(404, 'Task not found')
  const before = new Set(task.products.map(p => p.productId))
  const wanted = await prisma.$transaction(async (tx) => {
    await holdProjectProducts(tx, task.projectId)
    const checked = (await checkedTaskProducts(task.projectId, productIds, tx))!
    if (checked.length !== before.size || !checked.every(id => before.has(id))) await writeTaskProducts(tx, taskId, checked)
    return checked
  })
  if (wanted.length === before.size && wanted.every(id => before.has(id))) return wanted
  if (actor !== undefined) await recordTaskActivity({ taskId, kind: 'EDITED', actor, detail: { fields: ['productIds'] } })
  await notifyProjectBoards(task.projectId)
  triggerSnapshotPush()
  return wanted
}
