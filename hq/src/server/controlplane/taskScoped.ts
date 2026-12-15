/** The scoping every task operation starts with — split from taskOps.ts so taskWriteOps.ts can share it. */
import { prisma } from 'wasp/server'
import { ControlPlaneError, type CallerContext } from './types'
import { requireProjectEntitlement, requireSeen, type ProjectUse } from './authorize'
import { noTask } from './taskKey'

/** Loads a task's scoping fields and checks the caller may reach it — the run's
 *  boundary and its person's membership of the task's project, as the browser
 *  checks the same task (ADR-0062, adr-0101) — before any op touches it.
 *  `use` is what the op does with it, `work` when it doesn't say; the answer says whether the person sees the work. */
export async function loadTaskScoped(
  ctx: CallerContext,
  taskId: string,
  what: string,
  use: ProjectUse = 'work',
) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true, runState: true },
  })
  if (!task) throw new ControlPlaneError('not_found', noTask(taskId).refusal)
  await requireSeen(ctx, task.projectId, what, noTask(taskId).refusal)
  return { ...task, ...(await requireProjectEntitlement(ctx, task.projectId, what, use)) }
}
