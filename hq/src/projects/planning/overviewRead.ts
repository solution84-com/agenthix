/**
 * A project's Overview in its three questions (roadmap.md RD13 to RD18): are we on track, what needs someone, what is
 * happening now. Who doesn't see the project's work is told only what is late or at risk, and of nothing running: no
 * query for the rest is made for them.
 */
import { prisma } from 'wasp/server'
import { needsPersonReason, roleWorks, TASK_STATES, type AgentRef, type NeedsPersonReason, type TaskState } from '@agenthix/core'
import { LOST_ACCESS_REASON, NO_AGENT_REASON, REWORDED_REASON, WAITING_FOR_ANSWER_REASON } from '../../agents/taskExecutionReasons'
import { peopleByIds } from '../../server/identity/people'
import { isProjectClosed } from '../closedProject'
import { executionFactsOf } from '../executionState'
import { projectRole, projectRolesOf } from '../membership'
import { requireTasksReader } from '../taskAccess'
import { withDisplayReasons } from '../taskReasonDisplay'
import { waitsOnItsSite } from '../workroom/workroomRules'
import { dayOf, planCards } from './planCards'
import type { Split } from './progress'
import { milestonesOfProject } from './roadmapRead'
import type { RoadmapSection } from './roadmapTypes'
import { readerOf, userOf } from './subtasks'

type Ctx = { user?: { id: string } | null }

/** How many milestones each group shows, and how many rows what is late or at risk fills up to. */
export const OVERVIEW_MILESTONES = 3
export const OVERVIEW_ROWS = 5

export type OverviewMilestone = Pick<RoadmapSection, 'milestone' | 'total' | 'unseen'> & { split: Split }

type OverviewTask = { id: string; key: string; title: string }

export type AttentionRow = { task: OverviewTask } & (
  /** Its agent asks something, or a limit stopped it; `forYou`: it is the reader's to answer. */
  | { kind: 'waiting'; agent: AgentRef | null; ask: Exclude<NeedsPersonReason, 'failed' | 'access'>; forYou: boolean; since: Date; why: string | null }
  /** Held since the person it is for lost the work here (adr-0089), to the admins, who say who it is for; `worksHere`: they can work here again. */
  | { kind: 'lostAccess'; agent: AgentRef | null; person: { userId: string; name: string }; worksHere: boolean }
  | { kind: 'failed'; agent: AgentRef | null; since: Date; why: string | null }
  | { kind: 'noAgent' }
  /** Someone who can't see the work changed what it says, and no member has read it since (access.md A10). */
  | { kind: 'held'; agent: AgentRef | null; changedBy: string; since: Date }
  | { kind: 'late'; agent: AgentRef | null; due: string }
  | { kind: 'atRisk'; why: string }
)

export type ProjectOverviewAnswer = {
  /** This project's own, then the others its tasks are in: each next first, the soonest few (RD13). */
  milestones: { ours: OverviewMilestone[]; others: OverviewMilestone[] }
  attention: AttentionRow[]
  /** How many more are late or at risk than are listed. */
  more: number
  /** The project's tasks by state, and all of them. */
  counts: Record<TaskState, number> & { total: number }
  running: { task: OverviewTask; agent: AgentRef | null; since: Date | null }[]
}

const AT_WORK = {
  id: true, number: true, title: true, projectId: true, state: true, runState: true, runStateReason: true, runId: true, updatedAt: true,
  rewordedAt: true, rewordedById: true, onBehalfOfUserId: true, runOnBehalfOfUserId: true, assignedAgent: { select: { id: true, name: true, handle: true } },
} as const

/** `mayChoose`: the reader says who its tasks are for, an admin of a project that isn't closed. */
async function readAtWork(projectId: string, projectKey: string, me: string, mayChoose: boolean): Promise<Pick<ProjectOverviewAnswer, 'attention' | 'running'>> {
  const stored = await prisma.task.findMany({
    where: {
      projectId, archived: false,
      OR: [{ runState: { in: ['RUN_BLOCKED', 'RUN_FAILED', 'RUN_ACTIVE'] } }, { assignedAgentId: null, state: { not: 'DONE' }, OR: [{ runState: 'RUN_QUEUED' }, { runStateReason: NO_AGENT_REASON }] }],
    },
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], select: AT_WORK,
  })
  // As stored: what is shown names who changed the words.
  const held = new Set(stored.filter(t => t.runState === 'RUN_BLOCKED' && t.runStateReason === REWORDED_REASON).map(t => t.id))
  const rows = await withDisplayReasons(stored)
  const active = rows.filter(t => t.runState === 'RUN_ACTIVE' && !waitsOnItsSite(t))
  const lost = rows.filter(t => t.runState === 'RUN_BLOCKED' && t.runStateReason === LOST_ACCESS_REASON).map(t => t.onBehalfOfUserId)
  const [people, roles, starts] = await Promise.all([
    peopleByIds([...rows.flatMap(t => (t.rewordedById ? [t.rewordedById] : [])), ...lost]),
    projectRolesOf(projectId, lost),
    prisma.taskActivity.findMany({ where: { kind: 'RUN_STARTED', runId: { in: active.flatMap(t => (t.runId ? [t.runId] : [])) } }, select: { runId: true, createdAt: true } }),
  ])
  const startedAt = new Map(starts.map(s => [s.runId, s.createdAt]))
  const named = (t: (typeof rows)[number]) => ({ task: { id: t.id, key: `${projectKey}-${t.number}`, title: t.title }, agent: t.assignedAgent })
  const attention = rows.flatMap((t): AttentionRow[] => {
    if (t.runState === 'RUN_ACTIVE') return []
    if (t.runState === 'RUN_QUEUED' || t.runState === 'RUN_NONE') return [{ task: named(t).task, kind: 'noAgent' }]
    if (held.has(t.id)) return [{ ...named(t), kind: 'held', changedBy: (t.rewordedById && people.get(t.rewordedById)?.name) || 'Someone', since: t.rewordedAt ?? t.updatedAt }]
    const need = needsPersonReason({ kind: 'task', taskState: t.state, ...executionFactsOf(t.runState, t.runStateReason) })
    // Another agent's answer is not a person's to give.
    if (need === null || (t.runState === 'RUN_BLOCKED' && t.runStateReason === WAITING_FOR_ANSWER_REASON)) return []
    if (need === 'access') {
      // Nobody else can do anything about it: to them it is in the plan, late or at risk as any other.
      const userId = t.onBehalfOfUserId
      return mayChoose ? [{ ...named(t), kind: 'lostAccess', person: { userId, name: people.get(userId)?.name ?? 'Someone' }, worksHere: roleWorks(roles.get(userId)) && people.get(userId)?.state === 'active' }] : []
    }
    if (need === 'failed') return [{ ...named(t), kind: 'failed', since: t.updatedAt, why: t.runStateReason }]
    return [{ ...named(t), kind: 'waiting', ask: need, forYou: (t.runOnBehalfOfUserId ?? t.onBehalfOfUserId) === me, since: t.updatedAt, why: t.runStateReason }]
  })
  const order: AttentionRow['kind'][] = ['waiting', 'lostAccess', 'failed', 'noAgent', 'held']
  return {
    attention: order.flatMap(kind => attention.filter(r => r.kind === kind)),
    running: active.map(t => ({ ...named(t), since: (t.runId && startedAt.get(t.runId)) || null })),
  }
}

/** As `setTaskOnBehalfOf` decides: the project's admins, while it isn't closed. */
const mayChooseWhoFor = async (projectId: string, userId: string): Promise<boolean> =>
  (await projectRole(projectId, userId)) === 'ADMIN' && !(await isProjectClosed(projectId))

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** `today`: the reader's day, as the browser says it, which only Late reads; else the server's, in UTC. */
export const getProjectOverview = async (args: { projectId: string; today?: string }, context: Ctx): Promise<ProjectOverviewAnswer> => {
  const me = userOf(context)
  const { projectId } = args
  const { seesWork } = await requireTasksReader(projectId, me)
  const today = typeof args.today === 'string' && DAY.test(args.today) ? args.today : dayOf(new Date())!
  const reader = await readerOf(me)
  const projectKey = reader.projects.get(projectId)!.key
  const [{ sections, plan }, late, states, work] = await Promise.all([
    milestonesOfProject(reader, projectId),
    prisma.task.findMany({
      where: { projectId, archived: false, state: { not: 'DONE' }, planFinish: { lt: new Date(`${today}T00:00:00Z`) } },
      orderBy: [{ planFinish: 'asc' }, { number: 'asc' }], select: { id: true, number: true, title: true, planFinish: true, assignedAgent: { select: { id: true, name: true, handle: true } } },
    }),
    prisma.task.groupBy({ by: ['state'], where: { projectId, archived: false }, _count: { _all: true } }),
    seesWork ? mayChooseWhoFor(projectId, me).then(may => readAtWork(projectId, projectKey, me, may)) : { attention: [], running: [] },
  ])
  const inThem = await planCards(plan, sections.flatMap(s => s.section.tops.map(t => t.id)), reader)
  const risky = sections.flatMap(s => s.section.tops.flatMap(t => inThem.get(t.id) ?? [])).filter(c => c.atRisk !== null)
  // One row a task, under what most needs someone.
  const listed = new Set(work.attention.map(r => r.task.id))
  const unlisted = (id: string) => !listed.has(id) && !!listed.add(id)
  const rest: AttentionRow[] = [
    ...late.filter(t => unlisted(t.id)).map((t): AttentionRow => ({ kind: 'late', task: { id: t.id, key: `${projectKey}-${t.number}`, title: t.title }, agent: t.assignedAgent, due: dayOf(t.planFinish)! })),
    ...risky.filter(c => unlisted(c.id)).map((c): AttentionRow => ({ kind: 'atRisk', task: { id: c.id, key: c.key, title: c.title }, why: c.atRisk! })),
  ]
  const shown = rest.slice(0, Math.max(0, OVERVIEW_ROWS - work.attention.length))
  const counts = { ...Object.fromEntries(TASK_STATES.map(s => [s, states.find(x => x.state === s)?._count._all ?? 0])) as Record<TaskState, number>, total: states.reduce((n, s) => n + s._count._all, 0) }
  const soonest = (ours: boolean) => sections.filter(s => (s.projectId === projectId) === ours).slice(0, OVERVIEW_MILESTONES)
    .map(({ milestone, section: s }): OverviewMilestone => ({ milestone, total: s.total, split: s.split!, unseen: s.unseen }))
  return {
    milestones: { ours: soonest(true), others: soonest(false) },
    attention: [...work.attention, ...shown], more: rest.length - shown.length, counts, running: work.running,
  }
}
