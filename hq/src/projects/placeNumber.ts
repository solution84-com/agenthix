/**
 * A project's one number sequence, which its tasks and its milestones share (planning spec RM12): `STRAT-14` is a task
 * or a milestone, never both. No index spans the two tables, so everything that makes either takes its number here.
 */
import type { Prisma } from '@prisma/client'
import { lockProjectOrder } from './taskPlace'

type Tx = Prisma.TransactionClient

/**
 * The project's next number. Takes the project's order lock, held until the transaction ends, so of two made at once
 * the second reads the first's number. The transaction must be at the default isolation: at Serializable it would keep
 * the view it had before it waited for the lock.
 */
export async function nextPlaceNumber(tx: Tx, projectId: string): Promise<number> {
  await lockProjectOrder(tx, projectId)
  const [task, milestone] = [
    await tx.task.aggregate({ where: { projectId }, _max: { number: true } }),
    await tx.milestone.aggregate({ where: { projectId }, _max: { number: true } }),
  ]
  return Math.max(task._max.number ?? 0, milestone._max.number ?? 0) + 1
}
