/**
 * The tasks whose runs need someone (Home and Questions spec, Questions, issues and tasks): one that asks for an okay or an answer is a
 * question, and one that failed, is held or couldn't start is an issue. One read, for a project's Overview and for Home
 * over every project the reader works in, so that a task never says two things. Only for who sees the work.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'
import { needsPersonReason, roleWorks, type AgentRef } from '@agenthix/core'
import { isAnswerWait, LOST_ACCESS_REASON, NEW_OWNER_REASON, NO_AGENT_REASON, REWORDED_REASON } from '../../agents/taskExecutionReasons'
import { peopleByIds } from '../../server/identity/people'
import { executionFactsOf } from '../executionState'
import { projectRolesOf } from '../membership'
import { withDisplayReasons } from '../taskReasonDisplay'
import { COULD_NOT_START } from './needPlaces'

export type WorkProject = { id: string; key: string; name: string }

/** `mine`: it is the reader's to settle: their run, or their task. `mayDismiss`: theirs, and a run or a start that is over. */
export type NeedRow = { task: { id: string; key: string; title: string }; project: WorkProject; mine: boolean; mayDismiss: boolean; /** Whose it is. */ whose: string } & (
  /** Its agent asks for an okay or an answer. */
  | { kind: 'asks'; ask: 'approval' | 'answer'; agent: AgentRef | null; since: Date; why: string | null }
  /** A limit stopped its run. */
  | { kind: 'limit'; agent: AgentRef | null; since: Date; why: string | null }
  /** Held since the person it is for lost the work here (adr-0089), to those who say who it is for; `worksHere`: they can work here again. */
  | { kind: 'lostAccess'; agent: AgentRef | null; person: { userId: string; name: string }; worksHere: boolean }
  /** Its connected agent said it can't go on until its person does something, which is theirs to do (R2). */
  | { kind: 'reported'; agentName: string; since: Date; where: string | null; link: string | null }
  | { kind: 'failed'; agent: AgentRef | null; since: Date; why: string | null }
  | { kind: 'noAgent' }
  /** It was to start, and what set it can't start it. */
  | { kind: 'notStarted'; since: Date; why: string }
  /** Someone who can't see the work changed what it says, and no member has read it since (access.md A10), or its new owner hasn't read it (`changedBy` null). */
  | { kind: 'held'; agent: AgentRef | null; changedBy: string | null; since: Date }
)

export const isQuestion = (n: Pick<NeedRow, 'kind'>): boolean => n.kind === 'asks'

const SELECT = {
  id: true, number: true, title: true, projectId: true, state: true, runState: true, runStateReason: true, updatedAt: true,
  rewordedAt: true, rewordedById: true, onBehalfOfUserId: true, runOnBehalfOfUserId: true, assignedAgent: { select: { id: true, name: true, handle: true } },
  assignedUserId: true, assignedConnectionId: true, assignedViaConnection: true, reportedState: true, reportedWhere: true, reportedLink: true, reportedAt: true,
} as const satisfies Prisma.TaskSelect

/** Of the tasks whose connected agent needs its person, those where that is a question it asked them: one that waits, or settled since it said so. */
export async function askedByItsAgent(tasks: readonly { id: string; assignedUserId: string | null; assignedConnectionId: string | null; reportedState: string | null; reportedAt: Date | null }[]): Promise<Set<string>> {
  const waiting = new Map(tasks.filter(t => t.assignedConnectionId && t.reportedState === 'NEEDS_YOU').map(t => [t.id, t]))
  if (waiting.size === 0) return new Set()
  const questions = await prisma.question.findMany({
    where: { taskId: { in: [...waiting.keys()] }, holdsUpWork: true }, select: { taskId: true, forUserId: true, connectionId: true, state: true, settledAt: true },
  })
  return new Set(questions.flatMap(q => {
    const t = waiting.get(q.taskId!)!
    const its = q.connectionId === t.assignedConnectionId && q.forUserId === t.assignedUserId && (q.state === 'OPEN' || (!!q.settledAt && !!t.reportedAt && q.settledAt > t.reportedAt))
    return its ? [t.id] : []
  }))
}

/** What needs its person first, as it is listed. */
const ORDER: NeedRow['kind'][] = ['asks', 'reported', 'lostAccess', 'failed', 'limit', 'noAgent', 'notStarted', 'held']

/**
 * `mayChooseIn`: the projects where the reader says who its tasks are for, whoever works there while it is open. A task
 * whose person lost access is told of only there, and is each of theirs to settle.
 */
export async function readNeeds(projects: readonly WorkProject[], me: string, mayChooseIn: ReadonlySet<string>): Promise<NeedRow[]> {
  if (projects.length === 0) return []
  const byId = new Map(projects.map(p => [p.id, p]))
  const stored = await prisma.task.findMany({
    where: {
      projectId: { in: [...byId.keys()] }, archived: false,
      OR: [
        { runState: { in: ['RUN_BLOCKED', 'RUN_FAILED'] } },
        { state: { not: 'DONE' }, runState: { in: ['RUN_NONE', 'RUN_QUEUED'] }, runStateReason: { in: [...COULD_NOT_START] } },
        { state: { not: 'DONE' }, runState: 'RUN_QUEUED', assignedAgentId: null },
        { state: { not: 'DONE' }, assignedConnectionId: { not: null }, reportedState: 'NEEDS_YOU' },
      ],
    },
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], select: SELECT,
  })
  const asked = await askedByItsAgent(stored)
  // As stored: what is shown names who changed the words.
  const reasonOf = new Map(stored.map(t => [t.id, t.runStateReason]))
  const rows = await withDisplayReasons(stored)
  const lost = rows.filter(t => t.runState === 'RUN_BLOCKED' && reasonOf.get(t.id) === LOST_ACCESS_REASON)
  const [people, roles] = await Promise.all([
    peopleByIds([...new Set(rows.flatMap(t => [t.onBehalfOfUserId, ...(t.assignedUserId ? [t.assignedUserId] : []), ...(t.runOnBehalfOfUserId ? [t.runOnBehalfOfUserId] : []), ...(t.rewordedById ? [t.rewordedById] : [])]))]),
    Promise.all([...new Set(lost.map(t => t.projectId))].map(async id => [id, await projectRolesOf(id, lost.filter(t => t.projectId === id).map(t => t.onBehalfOfUserId))] as const)),
  ])
  const rolesIn = new Map(roles)
  const nameOf = (id: string) => people.get(id)?.name ?? 'Someone'
  const needs = rows.flatMap((t): NeedRow[] => {
    const project = byId.get(t.projectId)!
    const reason = reasonOf.get(t.id) ?? null
    const runs = t.runOnBehalfOfUserId ?? t.onBehalfOfUserId
    const of = (whose: string) => ({ task: { id: t.id, key: `${project.key}-${t.number}`, title: t.title }, project, mine: whose === me, mayDismiss: false, whose: nameOf(whose) })
    const over = (whose: string) => ({ ...of(whose), mayDismiss: whose === me && t.runState !== 'RUN_QUEUED' })
    const agent = t.assignedAgent, since = t.updatedAt, why = t.runStateReason
    // Before what a run here left behind: this is who has the task now.
    if (t.state !== 'DONE' && t.assignedUserId && t.assignedConnectionId && t.reportedState === 'NEEDS_YOU') {
      // What it needs is the question it asked, which is listed itself; once answered, its agent is who acts next.
      if (asked.has(t.id)) return []
      return [{
        ...of(t.assignedUserId), kind: 'reported', agentName: t.assignedViaConnection ?? 'Its connected agent',
        since: t.reportedAt ?? since, where: t.reportedWhere, link: t.reportedLink,
      }]
    }
    if (t.runState === 'RUN_QUEUED' || t.runState === 'RUN_NONE') {
      return reason === null || reason === NO_AGENT_REASON || !COULD_NOT_START.includes(reason)
        ? [{ ...over(t.onBehalfOfUserId), kind: 'noAgent' }] : [{ ...over(t.onBehalfOfUserId), kind: 'notStarted', since, why: why ?? reason }]
    }
    if (t.runState === 'RUN_BLOCKED') {
      if (reason === NEW_OWNER_REASON) return [{ ...of(t.onBehalfOfUserId), kind: 'held', agent, changedBy: null, since }]
      if (reason === REWORDED_REASON) return [{ ...of(t.onBehalfOfUserId), kind: 'held', agent, changedBy: t.rewordedById ? nameOf(t.rewordedById) : 'Someone', since: t.rewordedAt ?? since }]
      // Another agent's answer is not a person's to give, and a person's is asked for by the question itself.
      if (isAnswerWait(reason)) return []
    }
    const need = needsPersonReason({ kind: 'task', taskState: t.state, ...executionFactsOf(t.runState, reason) }, mayChooseIn.has(t.projectId))
    if (need === null) return []
    if (need === 'access') {
      const userId = t.onBehalfOfUserId
      const worksHere = roleWorks(rolesIn.get(t.projectId)?.get(userId)) && people.get(userId)?.state === 'active'
      return [{ ...of(userId), mine: true, kind: 'lostAccess', agent, person: { userId, name: nameOf(userId) }, worksHere }]
    }
    if (need === 'approval' || need === 'answer') return [{ ...of(runs), kind: 'asks', ask: need, agent, since, why }]
    return [{ ...over(runs), kind: need, agent, since, why }]
  })
  const rank = new Map(ORDER.map((kind, i) => [kind, i]))
  return needs.sort((a, b) => Number(b.mine) - Number(a.mine) || rank.get(a.kind)! - rank.get(b.kind)!)
}
