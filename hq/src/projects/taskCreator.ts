/** Who made a task, for hq's own page of it (tasks.md T3): the first thing its Activity says, which whoever sees the task reads. */
import { prisma } from 'wasp/server'
import { usernames } from './onBehalfOfOperations'
import { personWords } from './personWords'

/** `userId`: the person, so their card can open; none for an agent. `viaConnection`: made through one, which `name` says. */
export type TaskCreator = { name: string; userId: string | null; viaConnection?: string }

/** Null for a task made before its Activity was kept, and for one hq made by itself. */
export async function creatorOf(taskId: string): Promise<TaskCreator | null> {
  const made = await prisma.taskActivity.findFirst({
    where: { taskId, kind: 'CREATED' }, orderBy: { createdAt: 'asc' }, select: { userId: true, viaConnection: true, agentId: true },
  })
  if (made?.userId) return { name: personWords(made, null, await usernames([made.userId])), userId: made.userId, ...(made.viaConnection ? { viaConnection: made.viaConnection } : {}) }
  if (!made?.agentId) return null
  const agent = await prisma.agent.findUnique({ where: { id: made.agentId }, select: { name: true } })
  return { name: agent?.name ?? 'A removed agent', userId: null }
}
