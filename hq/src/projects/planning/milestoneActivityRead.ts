/**
 * A milestone's Activity as it is read (roadmap.md RD10; access.md A14, A16). What was put on it or taken off in a project
 * the reader can't see is who did it and how many, never which.
 */
import { HttpError, prisma } from 'wasp/server'
import type { MilestoneActivityKind } from '@prisma/client'
import { usernames } from '../onBehalfOfOperations'
import { requireSeesTasks } from '../taskAccess'
import type { MilestoneActivityDetail } from './milestoneActivity'
import { MILESTONE_NOT_FOUND, projectOfMilestone } from './milestones'
import { projectsSeenBy } from './planRead'
import { userOf } from './subtasks'
import { personWords } from '../personWords'

export type MilestoneActivityRow = {
  id: string
  kind: MilestoneActivityKind
  by: 'person' | 'agent' | 'hq'
  /** "You" for the reader, and "Claude Code, for Avery" through a connection; null for hq, and for an agent where the reader can't see the task. */
  name: string | null
  /** The task put on it or taken off, where the reader sees it. */
  task: { id: string; key: string; title: string } | null
  /** How many tasks it is about: 1 for one they see, and those they can't that one person moved together; 0 for anything else. */
  tasks: number
  detail: MilestoneActivityDetail
  createdAt: Date
}

export const MILESTONE_ACTIVITY_PAGE = 100

/** Newest first, a page at a time: `before` is the `id` of the last row already shown. */
export const getMilestoneActivity = async (
  { milestoneId, before }: { milestoneId: string; before?: string | null }, context: { user?: { id: string } | null },
): Promise<{ rows: MilestoneActivityRow[]; more: boolean }> => {
  const me = userOf(context)
  await requireSeesTasks(await projectOfMilestone(milestoneId), me, MILESTONE_NOT_FOUND)
  if (before !== undefined && before !== null && typeof before !== 'string') throw new HttpError(400, 'before is the last row shown')
  const [found, projects] = await Promise.all([
    prisma.milestoneActivity.findMany({
      where: { milestoneId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MILESTONE_ACTIVITY_PAGE + 1, ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      include: { task: { select: { id: true, number: true, title: true, projectId: true } } },
    }),
    projectsSeenBy(me),
  ])
  const page = found.slice(0, MILESTONE_ACTIVITY_PAGE)
  const [people, agents] = await Promise.all([
    usernames(page.flatMap(r => (r.userId ? [r.userId] : []))),
    prisma.agent.findMany({ where: { id: { in: page.flatMap(r => (r.agentId ? [r.agentId] : [])) } }, select: { id: true, name: true } }),
  ])
  const agentNames = new Map(agents.map(a => [a.id, a.name]))
  const rows: MilestoneActivityRow[] = []
  let last: (typeof page)[number] | null = null
  for (const r of page) {
    const ofTask = r.kind === 'TASK_ADDED' || r.kind === 'TASK_TAKEN_OFF'
    const project = r.task ? projects.get(r.task.projectId) : undefined
    const hidden = ofTask && !project
    const previous = rows.at(-1)
    // Those out of sight that the same one moved one after another are one line, continued from its last.
    if (hidden && previous && last && previous.tasks > 0 && !previous.task && last.kind === r.kind && last.userId === r.userId && last.viaConnection === r.viaConnection && last.agentId === r.agentId) {
      previous.tasks++
      previous.id = r.id
      last = r
      continue
    }
    rows.push({
      id: r.id, kind: r.kind, createdAt: r.createdAt, tasks: ofTask ? 1 : 0, detail: r.detail as MilestoneActivityDetail,
      by: r.userId ? 'person' : r.agentId ? 'agent' : 'hq',
      name: r.userId ? personWords(r, me, people) : r.agentId && !hidden ? agentNames.get(r.agentId) ?? 'A removed agent' : null,
      task: project && r.task ? { id: r.task.id, key: `${project.key}-${r.task.number}`, title: r.task.title } : null,
    })
    last = r
  }
  return { rows, more: found.length > MILESTONE_ACTIVITY_PAGE }
}
