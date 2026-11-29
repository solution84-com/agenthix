/**
 * The live dependencies of a task chip's facts: the task by key or id, the task page's access rule (a member of its
 * project), and the one chip facts path for a working file.
 */
import { prisma } from 'wasp/server'
import { isProjectMember } from '../projects/membership'
import { isYourSpace } from '../projects/personalProject'
import { TASK_KEY } from '../shared/taskReferences'
import { fileFacts } from './fileFacts'
import { openFileDeps } from './openFileDeps'
import type { FoundTask, TaskReferenceDeps } from './taskReferenceFacts'

const TASK_SELECT = {
  id: true, number: true, title: true, state: true, projectId: true,
  project: { select: { key: true, personalOwnerId: true, personalSpace: true } },
} as const

async function findTask(task: string): Promise<FoundTask | null> {
  let row
  if (TASK_KEY.test(task)) {
    const [, projectKey, number] = /^(.+)-(\d+)$/.exec(task)!
    row = await prisma.task.findFirst({ where: { number: Number(number), project: { key: projectKey } }, select: TASK_SELECT })
  } else {
    row = await prisma.task.findUnique({ where: { id: task }, select: TASK_SELECT })
  }
  if (!row) return null
  return {
    id: row.id, key: `${row.project.key}-${row.number}`, title: row.title, state: row.state,
    projectId: row.projectId, yourSpace: isYourSpace(row.project),
  }
}

export const taskReferenceFactsDeps: TaskReferenceDeps = {
  findTask,
  canSee: isProjectMember,
  fileFacts: (refs, userId) => fileFacts(refs, userId, openFileDeps),
}
