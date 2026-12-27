/**
 * What Plan Sprint reads beside the sprint (spec N1, the Sprints design's planning screen): the project's Backlog and
 * To do tasks that are in no sprint, of every type, in rank order, as cards, each with its parent, which the
 * Parent filter and Group by parent read. Access is the caller's to check; this only reads.
 */
import { boardCard, readCards, type BoardCard } from './boardCardService'
import { parentsOf } from './planning/pointers'
import type { TasksReader } from './taskAccess'

export type SprintPlanning = {
  /** Backlog and To do, in no sprint, not archived: what can be planned in. */
  tasks: BoardCard[]
}

export async function readSprintPlanning(projectId: string, reader: TasksReader): Promise<SprintPlanning> {
  const rows = await readCards({
    projectId, sprintId: null, state: { in: ['BACKLOG', 'TODO'] },
  })
  const parents = await parentsOf(rows, reader.userId)
  return { tasks: rows.map(t => boardCard(t, reader.seesWork, parents, reader.mayChooseOwner)) }
}
