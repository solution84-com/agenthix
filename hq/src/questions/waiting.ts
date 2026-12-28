/**
 * Whom a task waits for (Home and Questions spec, O10): everyone with an open question on it that holds up work. Never stored, so it
 * can't be left wrong. Each reader is told of the questions they may see (access.ts), and of none in a closed project.
 */
import { prisma } from 'wasp/server'
import { OPEN_PROJECT } from '../projects/closedProject'
import { usernames } from '../projects/onBehalfOfOperations'
import { seenBy } from './access'

/** The reader, and others by name. Kept here because hq's server can't build a file that imports from `@agenthix/ui`. */
export type TaskWaitsFor = { you: boolean; others: string[] }

/** By task, in the order they were first asked; a task that waits for nobody has no entry. */
export async function waitsForPeople(taskIds: readonly string[], readerId: string): Promise<Map<string, TaskWaitsFor>> {
  // Read for none too, so the number of queries is the same however many tasks there are.
  const rows = await prisma.question.findMany({
    where: { AND: [{ taskId: { in: [...taskIds] }, state: 'OPEN', holdsUpWork: true, project: OPEN_PROJECT }, seenBy(readerId)] },
    orderBy: { createdAt: 'asc' }, select: { taskId: true, forUserId: true },
  })
  const names = await usernames([...new Set(rows.map(r => r.forUserId))])
  const people = new Map<string, Set<string>>()
  for (const r of rows) people.set(r.taskId!, (people.get(r.taskId!) ?? new Set()).add(r.forUserId))
  return new Map([...people].map(([taskId, ids]) => [taskId, {
    you: ids.has(readerId), others: [...ids].filter(id => id !== readerId).map(id => names.get(id) ?? 'A removed person'),
  }]))
}
