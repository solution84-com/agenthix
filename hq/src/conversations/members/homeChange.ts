/**
 * Changing a conversation's home (the unit's collaboration spec, section 3; adr-0208): an admin moves it to a project
 * they may work in (a member's role, not a viewer's) or to their own space. A task's conversation keeps its task's
 * project.
 *
 * **Nothing moves.** Every record keeps the source places it was written with, so nobody gains the old home's records
 * and nobody loses their own; only where work runs by default, who pays for talk from then on and where its artefacts
 * are listed follow the new home. One reader derived a label from the home at read time, a ledger entry kept before
 * labels (long/partSegments.ts): such entries are given the label they read as now, in the same step, so the change
 * relabels nothing. A space home is its row's `openedById` (membership.ts), so moving to the admin's own space sets it.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { ChangeConversationHomeArgs, GetHomeChoicesArgs, HomeChange, HomeChoices } from '@agenthix/core'
import { requireConversationReader } from '../readingRule'
import { labelEntries } from '../long/partSegments'
import type { KeptEntry } from '../long/ledgerHead'
import { homeViewOf } from './homeView'
import { isConversationAdmin } from './reading'
import { MEMBER_REFUSALS } from './roles'

type Ctx = { user?: { id: string } | null }
type Tx = Prisma.TransactionClient

export const HOME_REFUSALS = {
  notAProjectOfYours: 'A conversation can be moved only to a project you work in. Nothing was changed.',
  sayWhere: 'Say where to move it: a project, or your own space. Nothing was changed.',
  agentConversation: "An agent conversation belongs to the project of the task that asked, so it can't be moved. Nothing was changed.",
} as const

/** An agent conversation stays in its asking task's project, where *My agent conversations* lists it. */
export async function isAgentConversation(conversationId: string): Promise<boolean> {
  return (await prisma.agentConversation.findUnique({ where: { conversationId }, select: { conversationId: true } })) !== null
}

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

/** The projects this person may move a conversation to: those they work in, never a personal or a closed project. */
async function projectsWorkedIn(userId: string) {
  return prisma.project.findMany({
    where: { personalOwnerId: null, closedAt: null, members: { some: { userId, role: { in: ['ADMIN', 'MEMBER'] } } } },
    select: { id: true, name: true, key: true },
    orderBy: { name: 'asc' },
  })
}

/** Whether this person may change the home: an admin of a conversation with members of its own that is not closed. */
async function mayChange(ref: { id: string; home: string }, status: string, userId: string): Promise<boolean> {
  return ref.home !== 'TASK' && status !== 'CLOSED' && (await isConversationAdmin(ref.id, userId)) && !(await isAgentConversation(ref.id))
}

export const getHomeChoices = async (args: GetHomeChoicesArgs, context: Ctx): Promise<HomeChoices> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  const { status } = await prisma.conversation.findUniqueOrThrow({ where: { id: ref.id }, select: { status: true } })
  const current = await homeViewOf(ref, userId)
  if (!(await mayChange(ref, status, userId))) return { current, mayChange: false, projects: [], ownSpace: false }
  const projects = (await projectsWorkedIn(userId)).filter(p => !(ref.home === 'PROJECT' && p.id === ref.projectId))
  return {
    current, mayChange: true,
    projects: projects.map(p => ({ projectId: p.id, name: p.name, key: p.key })),
    ownSpace: !(ref.home === 'PERSON' && ref.openedById === userId),
  }
}

/** Ledger entries kept before labels read their label from the home: each is given the one it reads as now. */
async function keepLedgerLabels(tx: Tx, conversationId: string): Promise<void> {
  const freeze = async (entries: KeptEntry[]): Promise<KeptEntry[] | null> => {
    if (!entries.some(e => !e.places && !e.operationId)) return null
    const labelled = await labelEntries(conversationId, entries)
    return labelled.map(({ entry, sourcePlaces }) => (entry.places || entry.operationId ? entry : { ...entry, places: [...sourcePlaces] }))
  }
  const row = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { ledger: true } })
  const ledger = await freeze((row.ledger ?? []) as unknown as KeptEntry[])
  if (ledger) await tx.conversation.update({ where: { id: conversationId }, data: { ledger: ledger as unknown as Prisma.InputJsonValue } })
  for (const segment of await tx.conversationSegment.findMany({ where: { conversationId }, select: { id: true, ledgerHead: true } })) {
    const head = await freeze((segment.ledgerHead ?? []) as unknown as KeptEntry[])
    if (head) await tx.conversationSegment.update({ where: { id: segment.id }, data: { ledgerHead: head as unknown as Prisma.InputJsonValue } })
  }
}

export const changeConversationHome = async (args: ChangeConversationHomeArgs, context: Ctx): Promise<HomeChange> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  const to = args?.to
  if (!to || (to.kind !== 'space' && !(to.kind === 'project' && typeof to.projectId === 'string' && to.projectId !== ''))) {
    throw new HttpError(400, HOME_REFUSALS.sayWhere)
  }
  if (ref.home === 'TASK') throw new HttpError(409, MEMBER_REFUSALS.derived)
  if (await isAgentConversation(ref.id)) throw new HttpError(409, HOME_REFUSALS.agentConversation)
  if (to.kind === 'project' && !(await projectsWorkedIn(userId)).some(p => p.id === to.projectId)) {
    throw new HttpError(403, HOME_REFUSALS.notAProjectOfYours)
  }
  const next = to.kind === 'project'
    ? { home: 'PROJECT' as const, projectId: to.projectId, openedById: undefined }
    : { home: 'PERSON' as const, projectId: null, openedById: userId }
  const facts = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${ref.id} FOR UPDATE`
    const row = await tx.conversation.findUniqueOrThrow({ where: { id: ref.id }, select: { home: true, projectId: true, openedById: true, status: true } })
    if (row.status === 'CLOSED') throw new HttpError(409, MEMBER_REFUSALS.closed)
    if (!(await tx.conversationMember.findFirst({ where: { conversationId: ref.id, personId: userId, role: 'ADMIN' }, select: { id: true } }))) {
      throw new HttpError(403, MEMBER_REFUSALS.adminOnly)
    }
    const same = row.home === next.home && (next.home === 'PROJECT' ? row.projectId === next.projectId : row.openedById === next.openedById)
    if (same) return { changed: false, home: row }
    await keepLedgerLabels(tx, ref.id)
    const home = { home: next.home, projectId: next.projectId, openedById: next.openedById ?? row.openedById }
    await tx.conversation.update({ where: { id: ref.id }, data: home })
    return { changed: true, home }
  }, { timeout: 30_000 })
  return { conversationId: ref.id, home: await homeViewOf(facts.home, userId), changed: facts.changed }
}
