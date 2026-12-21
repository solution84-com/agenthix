/**
 * Deleting a place takes its conversation records (adr-0206; the unit's collaboration safeguards, section 6):
 * deleting a project, or erasing a person's own space, deletes every message, operation and segment whose source
 * places include it, in every conversation, in the same step as the place — and the channels of that place, with
 * what they hold. Deleting a project also deletes every record of a conversation homed in it, a person's own words
 * there included, which carry no place. A label is never cleared: a record never becomes readable by losing its place. The ledger entries
 * that came from a deleted record go with it, since the ledger is shown to the lead as the record was, and so do the
 * notifications about a deleted operation or card, which carry its words. The voice recap of each conversation it
 * touched is cleared, since it may summarise what went.
 *
 * Read first, as `personSkillErasure` is: the caller runs the writes in its own transaction, interactive
 * (`deleteProject`) or batched (`erasePerson`). Numbers are never given back: `lastSeq` stays where it was.
 */
import type { Prisma } from '@prisma/client'
import type { LedgerEntry } from '../shared/conversations/protocol'
import { placeValues, type PlaceValue } from './sourcePlaces'

type Db = Pick<Prisma.TransactionClient, 'conversationMessage' | 'operation' | 'conversationSegment' | 'conversationArtefact' | 'conversationChannel' | 'conversation' | 'conversationAttachment' | 'comment' | 'commentReply' | 'notification'>
type Place = { type: 'project' | 'user'; id: string }

/** The records of these places, or in their channels, or of a conversation homed in one of these projects. */
function ofPlaces(values: PlaceValue[], projectIds: readonly string[]) {
  const homedThere = projectIds.length > 0 ? [{ conversation: { home: 'PROJECT' as const, projectId: { in: [...projectIds] } } }] : []
  return { OR: [{ sourcePlaces: { hasSome: values } }, { channel: { place: { in: values } } }, ...homedThere] }
}

/** The ledger without the entries a deleted record gave it; null when none did. */
export function prunedLedger(ledger: unknown, gone: { operationIds: ReadonlySet<string>; seqs: ReadonlySet<number> }): LedgerEntry[] | null {
  if (!Array.isArray(ledger)) return null
  const entries = ledger as LedgerEntry[]
  const kept = entries.filter(e => !(e.operationId && gone.operationIds.has(e.operationId)) && !(e.sourceSeq !== undefined && gone.seqs.has(e.sourceSeq)))
  return kept.length === entries.length ? null : kept
}

export async function conversationRecordErasure(db: Db, places: Place[]): Promise<Prisma.PrismaPromise<unknown>[]> {
  if (places.length === 0) return []
  const values = placeValues(places)
  const where = ofPlaces(values, places.filter(p => p.type === 'project').map(p => p.id))
  const [messages, operations] = await Promise.all([
    db.conversationMessage.findMany({ where, select: { id: true, kind: true, conversationId: true, seq: true, channelId: true } }),
    db.operation.findMany({ where, select: { id: true, conversationId: true } }),
  ])
  const touched = [...new Set([...messages, ...operations].map(r => r.conversationId))]
  const ledgers = touched.length > 0
    ? await db.conversation.findMany({ where: { id: { in: touched } }, select: { id: true, ledger: true } })
    : []
  const ledgerUpdates = ledgers.flatMap(c => {
    const gone = {
      operationIds: new Set(operations.filter(o => o.conversationId === c.id).map(o => o.id)),
      // The ledger names the main conversation's messages by number.
      seqs: new Set(messages.filter(m => m.conversationId === c.id && m.channelId === null).map(m => m.seq)),
    }
    const kept = prunedLedger(c.ledger, gone)
    return kept ? [db.conversation.update({ where: { id: c.id }, data: { ledger: kept as unknown as Prisma.InputJsonValue } })] : []
  })
  // A notification about a deleted operation or card goes with it: its title and line are the record's (notify.ts).
  const cards = messages.filter(m => m.kind === 'RESULT' || m.kind === 'APPROVAL_REQUEST')
  const noticeOf = [
    ...(operations.length > 0 ? [{ operationId: { in: operations.map(o => o.id) } }] : []),
    ...(cards.length > 0 ? [{ subjectKey: { in: cards.map(m => `card:${m.id}`) } }] : []),
  ]
  // A voice recap may summarise what goes: cleared in each conversation that held its records, has one of its channels
  // or is homed in one of its projects; first, while the channels are still there to find.
  const projectIds = places.filter(p => p.type === 'project').map(p => p.id)
  const recapsOf: Prisma.ConversationWhereInput[] = [
    ...(touched.length > 0 ? [{ id: { in: touched } }] : []),
    { channels: { some: { place: { in: values } } } },
    ...(projectIds.length > 0 ? [{ home: 'PROJECT' as const, projectId: { in: projectIds } }] : []),
  ]
  return [
    db.conversation.updateMany({ where: { voiceRecap: { not: null }, OR: recapsOf }, data: { voiceRecap: null } }),
    ...(noticeOf.length > 0 ? [db.notification.deleteMany({ where: { OR: noticeOf } })] : []),
    db.conversationMessage.deleteMany({ where }),
    db.operation.deleteMany({ where }),
    db.conversationSegment.deleteMany({ where }),
    // An attachment added in the place's channel; one on a deleted message went with it. hq's daily sweep removes
    // their folders, which no record names any more (adr-0203).
    db.conversationAttachment.deleteMany({ where: { sourcePlace: { in: values } } }),
    // An artefact's files go with its row: a store folder with no row is never served, and hq's daily sweep removes it.
    db.conversationArtefact.deleteMany({ where }),
    // A comment on the place's files, or quoting what came from it, goes with it (adr-0205); so does an agent's reply
    // whose turn read it. A comment on its artefacts or attachments went with their rows.
    db.commentReply.deleteMany({ where: { readPlaces: { hasSome: values } } }),
    db.comment.deleteMany({ where: { sourcePlace: { in: values } } }),
    // Last: a channel is refused while records point at it, and its records went above.
    db.conversationChannel.deleteMany({ where: { place: { in: values } } }),
    ...ledgerUpdates,
  ]
}
