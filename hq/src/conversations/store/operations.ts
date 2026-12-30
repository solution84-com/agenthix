/**
 * The one way an `Operation` row is made (adr-0206): every caller hands its row here, and hq labels it with the place
 * the work was admitted in — its boundary, or the conversation's home when it names none — before it is written.
 * Nothing a caller passes sets the label or the channel, and no agent's argument reaches either: hq routes the row
 * by the one rule (routing.ts), opening the place's channel when that is where it goes. A tool call's label
 * may grow later by the places the call read (`addPlacesRead`).
 */
import type { Prisma } from '@prisma/client'
import { boundaryPlace, homePlace, unionPlaces, type PlaceValue } from '../sourcePlaces'
import { partOfTurn, routeIn } from './routing'

/** The whole client (hq's own, or a transaction's): routing reads members, projects and channels on the same connection. */
type Db = Pick<Prisma.TransactionClient, 'operation' | 'conversation'>

/** An operation's row as its caller makes it: everything but the label, which is hq's. */
export type OperationRow = Omit<Prisma.OperationUncheckedCreateInput, 'sourcePlaces' | 'channelId'>

/**
 * The place an operation's work is admitted in: its boundary, or the home when it names none. That is where a turn's
 * authority runs (tools/mintTurnCapability.ts), so the label and the authority agree; it moves to `workPlaceFor`
 * (members/home.ts) together with the turn's place, once a member who cannot act in the home may speak.
 */
export async function admittedPlaces(db: Db, row: Pick<OperationRow, 'conversationId' | 'boundaryType' | 'boundaryId'>): Promise<PlaceValue[]> {
  const place = boundaryPlace(row.boundaryType, row.boundaryId)
  if (place) return [place]
  const home = await db.conversation.findUniqueOrThrow({
    where: { id: row.conversationId },
    select: { home: true, projectId: true, openedById: true },
  })
  return [homePlace(home)]
}

/**
 * Where the operation's records go (routing.ts), outside a task's conversation: work a channel's turn started stays in
 * that channel and carries its place, since its brief was written from what that turn read; what a run asks (`fromRun`)
 * likewise stays with the work that run does, and carries its places, since the asking words are that work's; any other
 * goes where the one rule puts the place it was admitted in. Its cards follow it (messages.ts).
 */
async function partOf(db: Prisma.TransactionClient, row: Pick<OperationRow, 'conversationId' | 'turnId'>, admitted: PlaceValue[], fromRun?: string): Promise<{ sourcePlaces: PlaceValue[]; channelId: string | null }> {
  const main = { sourcePlaces: admitted, channelId: null }
  const conversation = await db.conversation.findUnique({ where: { id: row.conversationId }, select: { home: true } })
  if (!conversation || conversation.home === 'TASK') return main
  const from = row.turnId ? await partOfTurn(db, row.conversationId, row.turnId) : null
  if (from) {
    const channel = await db.conversationChannel.findUnique({ where: { id: from }, select: { place: true } })
    if (channel) return { sourcePlaces: unionPlaces(admitted, [channel.place]), channelId: from }
  }
  const work = fromRun ? await db.operation.findFirst({
    where: { runId: fromRun, conversationId: row.conversationId }, orderBy: { createdAt: 'desc' }, select: { sourcePlaces: true, channelId: true },
  }) : null
  const sourcePlaces = work ? unionPlaces(admitted, work.sourcePlaces) : admitted
  if (work?.channelId) return { sourcePlaces, channelId: work.channelId }
  const routed = await routeIn(db, row.conversationId, sourcePlaces)
  return { sourcePlaces, channelId: routed?.channelId ?? null }
}

/**
 * The part an operation of this row will be written to, as `createOperation` routes it now: what a standing worker's
 * slot is chosen by before the row exists (work/workers/standingWorker.ts). The channel is opened if it must be.
 */
export async function partOfOperation(db: Db, row: Pick<OperationRow, 'conversationId' | 'turnId' | 'boundaryType' | 'boundaryId'>, fromRun?: string): Promise<string | null> {
  return (await partOf(db as Prisma.TransactionClient, row, await admittedPlaces(db, row), fromRun)).channelId
}

/**
 * `db.operation.create`, labelled and routed: the same arguments, with no label or channel among them. `fromRun`: the
 * run that asks, when an agent's run makes the row and no turn does.
 */
export async function createOperation<S extends Prisma.OperationSelect | undefined = undefined>(
  db: Db,
  { fromRun, ...args }: { data: OperationRow; select?: S; fromRun?: string },
): Promise<S extends Prisma.OperationSelect ? Prisma.OperationGetPayload<{ select: S }> : Prisma.OperationGetPayload<object>> {
  const part = await partOf(db as Prisma.TransactionClient, args.data, await admittedPlaces(db, args.data), fromRun)
  // Prisma's create overloads cannot follow a generic select; the payload type above is the one it returns.
  return db.operation.create({ ...args, data: { ...args.data, ...part } } as Prisma.OperationCreateArgs) as never
}

/** A tool call's label grown by the places it read, when it ends; a row deleted meanwhile is left gone. */
export async function addPlacesRead(db: Pick<Prisma.TransactionClient, 'operation'>, operationId: string, read: Iterable<string>): Promise<PlaceValue[] | null> {
  const row = await db.operation.findUnique({ where: { id: operationId }, select: { sourcePlaces: true } })
  if (!row) return null
  const sourcePlaces = unionPlaces(row.sourcePlaces, read)
  if (sourcePlaces.length !== row.sourcePlaces.length) {
    await db.operation.updateMany({ where: { id: operationId }, data: { sourcePlaces } })
  }
  return sourcePlaces
}
