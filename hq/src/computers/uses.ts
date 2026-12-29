/**
 * Who uses which Computer: a conversation, or a task's, joins one and has it until it ends or it joins another. Each has
 * a folder and a branch of its own there, which this names; the Computer makes them (its work-folder.mjs).
 */
import { prisma } from 'wasp/server'
import type { Computer } from '@prisma/client'
import type { ComputerWork } from '@agenthix/core'
import { gitPersonForAgent } from '../branches/gitPeople'
import type { MayUse } from './approval'
import { NOT_ENDED } from './line'

/** Moved no oftener than this: every call of a tool looks. */
const USED_AGAIN_MS = 30_000

export type User = { sessionId: string; agentId: string; person: string; may: MayUse }

export async function joinComputer(computer: Pick<Computer, 'id' | 'state'>, { sessionId, agentId, person, may }: User): Promise<void> {
  const now = new Date()
  const by = { agentId, forUserId: person, approvedAt: may.approvedAt, joinedAt: now, lastUsedAt: now, waitedAt: computer.state === 'WAITING' ? now : null }
  await prisma.computerUse.upsert({ where: { computerId_sessionId: { computerId: computer.id, sessionId } }, create: { computerId: computer.id, sessionId, ...by }, update: by })
  await prisma.computer.updateMany({ where: { id: computer.id, state: 'RUNNING' }, data: { lastUsedAt: now } })
}

/**
 * The one it joined last, as the same agent for the same person, while that has not ended; where its setting is Ask,
 * only one a person approved. Else the one that person approved for the same agent in the same part of the same
 * conversation (`approvedInConversation`). A task's session is shared by all who run it, so each asks for themself.
 */
export async function computerOf(user: User, projectId: string): Promise<Computer | null> {
  const { sessionId, agentId, person, may } = user
  if (may.state === 'never') return null
  const own = await prisma.computerUse.findFirst({
    where: { sessionId, agentId, forUserId: person, computer: { projectId, state: { in: NOT_ENDED } }, ...(may.state === 'ask' ? { approvedAt: { not: null } } : {}) },
    orderBy: { joinedAt: 'desc' }, include: { computer: true },
  })
  if (own) return own.computer
  const theirs = await approvedInConversation(user, projectId)
  if (!theirs) return null
  await joinComputer(theirs.computer, { ...user, may: { ...may, approvedAt: theirs.approvedAt } })
  return theirs.computer
}

/**
 * Work in a conversation may go to several sessions, one for each workspace, and a person who approved the Computer in
 * one is not asked again in the next. Never past a Deny they gave there since, nor from a private channel to the rest
 * or back.
 */
async function approvedInConversation({ sessionId, agentId, person }: User, projectId: string) {
  const session = await prisma.agentSession.findUnique({ where: { id: sessionId }, select: { conversationId: true, taskId: true, userId: true, agentId: true, workerChannelId: true } })
  if (!session?.conversationId || session.taskId || session.userId !== person || session.agentId !== agentId) return null
  const same = { conversationId: session.conversationId, taskId: null, userId: person, agentId }
  const denied = await prisma.agentSession.findFirst({ where: { ...same, computerDeniedAt: { not: null } }, orderBy: { computerDeniedAt: 'desc' }, select: { computerDeniedAt: true } })
  return prisma.computerUse.findFirst({
    where: {
      agentId, forUserId: person, session: { ...same, workerChannelId: session.workerChannelId },
      approvedAt: { not: null, ...(denied?.computerDeniedAt ? { gt: denied.computerDeniedAt } : {}) },
      computer: { projectId, state: { in: ['WAITING', 'STARTING', 'RUNNING'] } },
    },
    orderBy: { joinedAt: 'desc' }, include: { computer: true },
  })
}

export async function usedNow(computer: Computer, { sessionId, person }: Pick<User, 'sessionId' | 'person'>): Promise<void> {
  const now = new Date()
  const mine = { computerId: computer.id, sessionId }
  if (computer.state === 'WAITING') {
    await prisma.computerUse.updateMany({ where: mine, data: { waitedAt: now } })
    return
  }
  const before = new Date(now.getTime() - USED_AGAIN_MS)
  await prisma.computerUse.updateMany({ where: { ...mine, OR: [{ lastUsedAt: { lt: before } }, { waitedAt: { not: null } }] }, data: { lastUsedAt: now, waitedAt: null } })
  const { conversationId } = await prisma.agentSession.findUniqueOrThrow({ where: { id: sessionId }, select: { conversationId: true } })
  // The person's other sessions in the conversation wait for it no longer either, so they need no notice of it.
  if (conversationId) await prisma.computerUse.updateMany({ where: { computerId: computer.id, waitedAt: { not: null }, forUserId: person, session: { conversationId } }, data: { waitedAt: null } })
  await prisma.computer.updateMany({ where: { id: computer.id, state: 'RUNNING', lastUsedAt: { lt: before } }, data: { lastUsedAt: now } })
}

/** The agent knows by itself that none comes, so it is neither carried on nor told so. */
export const waitsNoLonger = (sessionId: string, computerId?: string) =>
  prisma.computerUse.updateMany({ where: { sessionId, computerId, waitedAt: { not: null } }, data: { waitedAt: null } })

type Work = { conversationId: string | null; task: { number: number; project: { key: string } } | null }
/** What a piece of work is called on a Computer. A task's is its key, so that people know it by sight. */
export function workName(sessionId: string, session: Work | null): string {
  if (session?.task) return `${session.task.project.key}-${session.task.number}`.toLowerCase()
  return `chat-${(session?.conversationId ?? sessionId).replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase()}`
}

/** Its folder, its branch and whom it commits as. */
export async function workOf(sessionId: string, projectId: string, agentId: string): Promise<ComputerWork> {
  const session = await prisma.agentSession.findUnique({
    where: { id: sessionId }, select: { taskId: true, conversationId: true, task: { select: { number: true, project: { select: { key: true } } } } },
  })
  const name = workName(sessionId, session)
  const whose = session?.taskId ? { taskId: session.taskId } : session?.conversationId ? { conversationId: session.conversationId } : null
  // What it has done on the Site's own copy, where it has: its work goes on from there.
  const kept = whose ? await prisma.workspaceBranch.findMany({ where: { ownerType: 'project', ownerId: projectId, state: 'OPEN', deletedAt: null, fromComputer: false, ...whose }, select: { workspaceId: true, name: true } }) : []
  return { name, branch: `computer/${name}`, from: Object.fromEntries(kept.map(b => [b.workspaceId, b.name])), author: await gitPersonForAgent(agentId) }
}
