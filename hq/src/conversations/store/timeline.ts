/**
 * One timeline for a person (the unit's collaboration spec, section 5; safeguards, section 5): a viewer reads the main conversation and every part of it they may read, merged in the order the
 * records were written. Each part is numbered on its own, and no number reaches a client that would count what the
 * viewer cannot see: a view's `seq` is the time it was written (in milliseconds), and the cursor a screen pages back
 * from is a message's id, one it was given, whose place in the order hq looks up itself.
 *
 * The order is the time written, then the record's own number within its part, then its id: two records of one part
 * written in the same millisecond (a reply and the line hq writes with it) keep their order.
 */
import { HttpError, prisma } from 'wasp/server'
import type { ConversationMessage, Prisma } from '@prisma/client'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import type { ViewerFilter } from '../members/reading'
import { answeredInOf, toMessageView } from './messages'
import { withAnsweredIn } from './answeredIn'
import { projectPlace } from '../sourcePlaces'

/** The same answer for a message that is not there and one the viewer may not see. */
export const NOT_IN_YOUR_TIMELINE = 'That message is not in this conversation'

type Key = Pick<ConversationMessage, 'createdAt' | 'seq' | 'id'>

export const NEWEST_FIRST: Prisma.ConversationMessageOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { seq: 'desc' }, { id: 'desc' }]

/** Every record older in the timeline than this one. */
export function olderThan(key: Key): Prisma.ConversationMessageWhereInput {
  return {
    OR: [
      { createdAt: { lt: key.createdAt } },
      { createdAt: key.createdAt, seq: { lt: key.seq } },
      { createdAt: key.createdAt, seq: key.seq, id: { lt: key.id } },
    ],
  }
}

/** The number a view carries: the time it was written. */
export const timelineSeq = (createdAt: Date | string): number => (typeof createdAt === 'string' ? Date.parse(createdAt) : createdAt.getTime())

type SegmentTimes = ReadonlyMap<string, { firstAt: Date; lastAt: Date }>

/**
 * A view as the timeline gives it: `seq` is its time. A compaction's marker names its span by the times it began and
 * ended rather than by the main conversation's numbers, whose difference would count what the span folds that the
 * viewer may not see; a marker whose segment is not known names none.
 */
export function inTimeline(view: ConversationMessageView, segments: SegmentTimes = new Map()): ConversationMessageView {
  const out = { ...view, seq: timelineSeq(view.createdAt) } as ConversationMessageView
  if (out.kind !== 'SUMMARISED') return out
  const { firstSeq: _first, lastSeq: _last, ...body } = out.body
  const span = out.body.segmentId ? segments.get(out.body.segmentId) : undefined
  return { ...out, body: span ? { ...body, firstSeq: span.firstAt.getTime(), lastSeq: span.lastAt.getTime() } : body }
}

/** Views in their timeline form, the segments their markers name read in one query. */
export async function inTimelineAll(views: readonly ConversationMessageView[]): Promise<ConversationMessageView[]> {
  const ids = [...new Set(views.flatMap(v => (v.kind === 'SUMMARISED' && v.body.segmentId ? [v.body.segmentId] : [])))]
  const rows = ids.length === 0 ? [] : await prisma.conversationSegment.findMany({ where: { id: { in: ids } }, select: { id: true, firstAt: true, lastAt: true } })
  const segments = new Map(rows.map(r => [r.id, r]))
  return views.map(v => inTimeline(v, segments))
}

export type TimelinePage = {
  /** A message id the viewer was given: exact. */
  before?: string
  /** A time, as a client before 1.6 gives the oldest `seq` it holds. */
  beforeMs?: number
  limit: number
}

/**
 * A page of the viewer's timeline, newest first. Every row is still decided by `sees`, and the page is filled from
 * further back when one is left out. Paged by a time, a page never ends between two records of the same millisecond:
 * the next page, asked for by that time, would skip the rest of them.
 */
export async function readTimeline(conversationId: string, page: TimelinePage, shown: ViewerFilter): Promise<{ messages: ConversationMessageView[]; hasMore: boolean }> {
  let from: Prisma.ConversationMessageWhereInput = {}
  if (page.before !== undefined) {
    const row = typeof page.before === 'string' && page.before !== ''
      ? await prisma.conversationMessage.findFirst({ where: { id: page.before, conversationId } })
      : null
    if (!row || !shown.sees(row)) throw new HttpError(404, NOT_IN_YOUR_TIMELINE)
    from = olderThan(row)
  } else if (page.beforeMs !== undefined) {
    from = { createdAt: { lt: new Date(page.beforeMs) } }
  }
  const out: ConversationMessage[] = []
  for (;;) {
    const rows = await prisma.conversationMessage.findMany({
      where: { conversationId, ...shown.where(), ...from },
      orderBy: NEWEST_FIRST,
      take: page.limit + 1,
    })
    out.push(...rows.filter(row => shown.sees(row)))
    if (rows.length < page.limit + 1 || out.length > page.limit) break
    from = olderThan(rows[rows.length - 1]!)
  }
  let hasMore = out.length > page.limit
  let kept = out.slice(0, page.limit)
  if (hasMore && page.before === undefined && out[page.limit]!.createdAt.getTime() === kept[kept.length - 1]!.createdAt.getTime()) {
    const cut = kept[kept.length - 1]!.createdAt
    const whole = kept.filter(row => row.createdAt.getTime() !== cut.getTime())
    if (whole.length > 0) kept = whole
    else {
      // The whole page is one millisecond: it holds all of that millisecond, however many.
      kept = (await prisma.conversationMessage.findMany({ where: { conversationId, ...shown.where(), createdAt: cut }, orderBy: NEWEST_FIRST }))
        .filter(row => shown.sees(row))
      hasMore = await anyBefore(conversationId, cut, shown)
    }
  }
  return { messages: await inTimelineAll(kept.map(row => viewFor(row, shown))), hasMore }
}

/** A row's view for this viewer: a line in place of an answer names its project only to one who can access it. */
function viewFor(row: ConversationMessage, shown: ViewerFilter): ConversationMessageView {
  const view = toMessageView(row)
  const projectId = answeredInOf(row)
  return projectId && shown.sees({ sourcePlaces: [projectPlace(projectId)] }) ? withAnsweredIn(view, projectId) : view
}

async function anyBefore(conversationId: string, at: Date, shown: ViewerFilter): Promise<boolean> {
  let from: Prisma.ConversationMessageWhereInput = { createdAt: { lt: at } }
  for (;;) {
    const rows = await prisma.conversationMessage.findMany({ where: { conversationId, ...shown.where(), ...from }, orderBy: NEWEST_FIRST, take: 50 })
    if (rows.some(row => shown.sees(row))) return true
    if (rows.length < 50) return false
    from = olderThan(rows[rows.length - 1]!)
  }
}
