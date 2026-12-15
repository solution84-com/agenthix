/**
 * A task as a plan lists it (tasks.md T7, roadmap.md RD4): a subtask's row, a card on the roadmap, a row of what is in a
 * milestone. Only tasks the reader sees are made into one, and nothing in it is of the work.
 */
import { prisma } from 'wasp/server'
import { TASK_STATE_LABELS, type TaskState, type TaskTypeKind } from '@agenthix/core'
import { progressOf, riskOf, type Count, type Plan, type Sees } from './progress'
import type { SeenProject } from './planRead'

export type PlanCard = {
  id: string
  key: string
  title: string
  type: { name: string; kind: TaskTypeKind }
  /** Its own status: its column by name, and the state that column is in. */
  status: string
  state: TaskState
  project: SeenProject
  /** `YYYY-MM-DD`. */
  due: string | null
  /** Why it is at risk, in words; null when it isn't. */
  atRisk: string | null
  /** How far what is beneath it is; null when nothing is. */
  progress: Count | null
  /** Whether the reader may change it. */
  mayPlan: boolean
}

export type Reader = { projects: ReadonlyMap<string, SeenProject>; sees: Sees; plans: Sees; /** A run kept to its project (`riskOf`). */ staysHere?: boolean }

export const dayOf = (d: Date | null): string | null => d?.toISOString().slice(0, 10) ?? null

/** The cards of these tasks, by id, in the order they were made. One the reader doesn't see has none. */
export async function planCards(plan: Plan, ids: readonly string[], reader: Reader): Promise<Map<string, PlanCard>> {
  const rows = await prisma.task.findMany({
    where: { id: { in: [...ids] }, projectId: { in: [...reader.sees] } }, orderBy: [{ createdAt: 'asc' }, { projectId: 'asc' }, { number: 'asc' }],
    select: {
      id: true, number: true, title: true, state: true, planFinish: true, projectId: true,
      type: { select: { name: true, kind: true } }, typeColumn: { select: { name: true } },
    },
  })
  return new Map(rows.map((t) => {
    const project = reader.projects.get(t.projectId)!
    const progress = progressOf(plan, t.id)
    return [t.id, {
      id: t.id, key: `${project.key}-${t.number}`, title: t.title,
      // A task written before its type was is a Task.
      type: t.type ?? { name: 'Task', kind: 'TASK' as const },
      status: t.typeColumn?.name ?? TASK_STATE_LABELS[t.state], state: t.state, project,
      due: dayOf(t.planFinish), atRisk: riskOf(plan, t.id, reader.sees, reader.staysHere),
      progress: progress.total > 0 ? progress : null, mayPlan: reader.plans.has(t.projectId),
    }]
  }))
}
