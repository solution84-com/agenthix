/** Computers as their project's people see them. */
import { prisma } from 'wasp/server'
import type { Computer } from '@prisma/client'
import { secretsDb } from '../secrets/db'
import { environmentsForComputers } from '../secrets/environments'
import { usernames } from '../projects/onBehalfOfOperations'
import { placeInLine } from './line'
import { releaseAt } from './idle'
import { shortOfMemory } from './shortOfMemory'
import { TOLD_BEFORE_MS, type ComputerSettings } from './settings'

/** An app that people may open. */
export type ShownApp = { id: string; port: number; folder: string; branch: string; sessionId: string }

export type ShownComputer = {
  id: string
  state: Computer['state']
  /** Its place in the line, from 1, while it waits. */
  place: number | null
  /** While it waits: its site said that too little memory is free for it. */
  shortOfMemory: boolean
  /** Since it waits, starts or runs. */
  since: Date
  forPerson: string | null
  byAgent: string | null
  /** Who works on it, latest first: each conversation's or task's agent, and whom for. */
  users: { agent: string; forPerson: string | null; task: string | null }[]
  apps: ShownApp[]
  /** Whose secrets and variables it has. `since` it was given them: `changed`, or `refused` when Computers may not have them any more. */
  environment: { name: string; since: 'same' | 'changed' | 'refused' } | null
  /** Set once it is about to be released for being unused. */
  releasedAt: Date | null
  /** Why its work could not be saved. */
  problem: string | null
}
async function environmentOf({ projectId, environment, environmentAt }: Computer): Promise<ShownComputer['environment']> {
  if (environment === null) return null
  const shelf = { type: 'project' as const, id: projectId, environment }
  if (!environmentAt) return { name: environment, since: 'same' }
  if (!(await environmentsForComputers(shelf)).includes(environment)) return { name: environment, since: 'refused' }
  return { name: environment, since: await secretsDb().changedSince(shelf, environmentAt) ? 'changed' : 'same' }
}
/** A conversation's agent may work there in several sessions, and is named once. */
function onePerWork<U extends { agentId: string; forUserId: string; sessionId: string; session: { conversationId: string | null; task: unknown } }>(uses: U[]): U[] {
  const seen = new Set<string>()
  return uses.filter((u) => {
    const key = [u.agentId, u.forUserId, u.session.task ? u.sessionId : u.session.conversationId ?? u.sessionId].join(' ')
    return !seen.has(key) && !!seen.add(key)
  })
}
const sinceOf = (c: Computer) => (c.state === 'WAITING' ? c.askedAt : c.state === 'STARTING' ? c.startingAt : c.startedAt) ?? c.askedAt

export async function shownComputers(rows: Computer[], settings: ComputerSettings): Promise<ShownComputer[]> {
  const apps = await prisma.computerApp.findMany({ where: { computerId: { in: rows.filter(r => r.state === 'RUNNING').map(r => r.id) } }, orderBy: { port: 'asc' } })
  const uses = await prisma.computerUse.findMany({
    where: { computerId: { in: rows.map(r => r.id) } }, orderBy: { lastUsedAt: 'desc' },
    include: { session: { select: { conversationId: true, task: { select: { number: true, project: { select: { key: true } } } } } } },
  })
  const people = await usernames([...rows.map(r => r.askedForUserId), ...uses.map(u => u.forUserId)])
  const agentIds = [...rows.flatMap(r => (r.askedByAgentId ? [r.askedByAgentId] : [])), ...uses.map(u => u.agentId)]
  const agents = new Map((await prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } })).map(a => [a.id, a.name]))
  const now = Date.now()
  return Promise.all(rows.map(async (c) => {
    const releasedAt = c.state === 'RUNNING' ? releaseAt(c, settings.idleMinutes, now) : null
    return {
      id: c.id,
      state: c.state,
      place: c.state === 'WAITING' ? await placeInLine(c) : null,
      shortOfMemory: c.state === 'WAITING' && shortOfMemory.get(c.executionSiteId) === c.id,
      since: sinceOf(c),
      forPerson: people.get(c.askedForUserId) ?? null,
      byAgent: c.askedByAgentId ? agents.get(c.askedByAgentId) ?? null : null,
      users: onePerWork(uses.filter(u => u.computerId === c.id)).map(({ agentId, forUserId, session: { task } }) => ({
        agent: agents.get(agentId) ?? 'An agent', forPerson: people.get(forUserId) ?? null, task: task ? `${task.project.key}-${task.number}` : null,
      })),
      apps: apps.filter(a => a.computerId === c.id).map(({ id, port, folder, branch, sessionId }) => ({ id, port, folder, branch, sessionId })),
      environment: await environmentOf(c),
      releasedAt: releasedAt && releasedAt.getTime() - now <= TOLD_BEFORE_MS ? releasedAt : null,
      problem: c.state === 'ENDING' ? c.saveProblem : null,
    }
  }))
}
