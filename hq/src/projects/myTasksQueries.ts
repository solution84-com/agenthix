import { HttpError } from 'wasp/server'
import type { GetMyTasks } from 'wasp/server/operations'
import type { TaskListItem } from '@agenthix/core'
import { projectsWithWork } from './membership'
import { taskProjectsFilter } from './taskAccess'
import { withRunFacts } from './taskRunFacts'
import { shownPointers } from './planning/shownPointers'
import { LISTED_TASK_INCLUDE, projectTaskListItem, taskProjectRef } from './taskWire'
import { DONE_WINDOW_MS } from './doneWindow'

/** Finished work older than this is left out: Your tasks shows the last 30 days of it (spec §3). */
export { DONE_WINDOW_MS }

/**
 * Your tasks (every screen reviewed spec §3): the tasks done on the caller's
 * behalf, in every project whose tasks they see — their own space included. Finished
 * work only as far back as the Done view shows.
 */
export const getMyTasks: GetMyTasks<void, TaskListItem[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const since = new Date(Date.now() - DONE_WINDOW_MS)
  const tasks = await context.entities.Task.findMany({
    where: {
      onBehalfOfUserId: context.user.id,
      archived: false,
      project: taskProjectsFilter(context.user.id),
      OR: [{ state: { not: 'DONE' } }, { doneAt: { gte: since } }],
    },
    include: { ...LISTED_TASK_INCLUDE, project: { select: { id: true, name: true, key: true } } },
    orderBy: { createdAt: 'desc' },
  })
  const withWork = await projectsWithWork(tasks.map(t => t.projectId), context.user.id)
  const shown = await withRunFacts(tasks, t => withWork.has(t.projectId))
  const pointers = await shownPointers(tasks, context.user.id)
  return shown.map(t => ({ ...projectTaskListItem(t, withWork.has(t.projectId), pointers), project: taskProjectRef(t.project) }))
}
