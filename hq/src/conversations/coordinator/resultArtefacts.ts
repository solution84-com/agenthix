/**
 * The artefacts a piece of work published, for its RESULT card, so the lead names what was made rather than a path
 * its work wrote inside the artefact's working folder (index.html), which is not in Files.
 *
 * No record ties an artefact to an operation, so they are read from the artefacts' own records when the card is
 * written: of the operation's conversation and part, published from the operation's place since the work began.
 * The work began at the later of its brief and the end of the last other piece of work on the same worker (its
 * standing worker's session, or for a task's run its task), since a worker runs one piece of work at a time
 * (work/workers/queue.ts): what an earlier piece published while this one was queued is not this one's. Only those
 * count: the lead's own calls end all the time while work runs, and are no bound.
 *
 * An artefact is named only when everyone who may read the card may see it: of the card's own part, and from no place
 * beyond the card's own label (store/messages.ts, placeOf), so a card never carries a title its readers cannot open.
 */
import { prisma } from 'wasp/server'
import type { WorkspaceOwnerType } from '@prisma/client'
import { isArtefactKind, type ResultArtefact } from '@agenthix/core'
import { ENDED_OPERATION_STATES } from '../../shared/conversations/protocol'
import { boundaryPlace, homePlace, unionPlaces } from '../sourcePlaces'

/** The most a card names; more is very unusual for one brief. */
export const RESULT_ARTEFACTS_MAX = 10

export type WorkForArtefacts = {
  id: string
  conversationId: string
  channelId: string | null
  sourcePlaces: string[]
  boundaryType: WorkspaceOwnerType | null
  boundaryId: string | null
  createdAt: Date
  kind: string
  workerSessionId: string | null
  taskId: string | null
}

/** The label the card will carry: the operation's places, else its part's place (store/messages.ts, placeOf). */
async function cardPlaces(op: WorkForArtefacts): Promise<string[] | null> {
  if (op.sourcePlaces.length > 0) return unionPlaces(op.sourcePlaces)
  if (op.channelId) {
    const channel = await prisma.conversationChannel.findFirst({ where: { id: op.channelId, conversationId: op.conversationId }, select: { place: true } })
    return channel ? [channel.place] : null
  }
  const home = await prisma.conversation.findUnique({ where: { id: op.conversationId }, select: { home: true, projectId: true, openedById: true } })
  if (!home) return null
  try {
    return [homePlace(home)]
  } catch {
    return null
  }
}

/** When this piece of work began on its worker, as far as hq's records say. */
async function workBegan(op: WorkForArtefacts): Promise<Date> {
  const sameWorker = op.workerSessionId
    ? { workerSessionId: op.workerSessionId }
    : op.kind === 'TASK' && op.taskId ? { kind: 'TASK' as const, taskId: op.taskId } : null
  if (!sameWorker) return op.createdAt
  const before = await prisma.operation.findFirst({
    where: { conversationId: op.conversationId, ...sameWorker, state: { in: [...ENDED_OPERATION_STATES] }, id: { not: op.id } },
    orderBy: { updatedAt: 'desc' },
    select: { updatedAt: true },
  })
  return before && before.updatedAt > op.createdAt ? before.updatedAt : op.createdAt
}

export async function artefactsOfWork(op: WorkForArtefacts): Promise<ResultArtefact[]> {
  const place = boundaryPlace(op.boundaryType, op.boundaryId)
  if (!place) return []
  const allowed = await cardPlaces(op)
  if (!allowed) return []
  const since = await workBegan(op)
  const rows = await prisma.conversationArtefact.findMany({
    where: {
      conversationId: op.conversationId, channelId: op.channelId, deletedAt: null, removedAt: null,
      publishedAt: { gte: since }, sourcePlaces: { has: place },
    },
    orderBy: [{ firstShownAt: 'asc' }, { id: 'asc' }],
    select: { id: true, title: true, kind: true, sourcePlaces: true, firstShownAt: true },
    take: RESULT_ARTEFACTS_MAX * 2,
  })
  return rows
    .filter(r => r.sourcePlaces.every(p => allowed.includes(p)) && isArtefactKind(r.kind))
    .slice(0, RESULT_ARTEFACTS_MAX)
    .map(r => ({ id: r.id, title: r.title, kind: r.kind as ResultArtefact['kind'], first: !!r.firstShownAt && r.firstShownAt >= since }))
}
