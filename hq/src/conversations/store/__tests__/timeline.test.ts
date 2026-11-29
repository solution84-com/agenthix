/**
 * One timeline for a person (the unit's collaboration spec, section 5; safeguards, section 5, rule 21): with shared
 * conversations on, Mia reads the main conversation and the Design channel merged by time, and nothing she is given
 * — a page, `hasMore`, a view's number, a cursor's answer — differs with how many records she cannot see.
 *
 * Sam, Mia and Kernel are in a Storefront conversation. Mia can access Storefront and Design, not Payments. What is
 * hidden from her comes in three kinds: messages of the Payments channel; a main-conversation message labelled with
 * Payments (written before she joined); and a message of the Design channel that also carries Payments.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    conversationMessage: {
      findFirst: async ({ where }: { where: { id: string; conversationId: string } }) => db.rows.find(r => r.id === where.id && r.conversationId === where.conversationId) ?? null,
      findMany: async (q: Query) => findMany(q),
    },
    conversationSegment: { findMany: async () => db.segments },
  },
}))
vi.mock('../../sealing', () => ({ sealJson: (v: unknown) => JSON.stringify(v), openJson: (v: string) => JSON.parse(v) }))

import { NOT_IN_YOUR_TIMELINE, readTimeline } from '../timeline'
import { filterFrom } from '../../members/reading'

const STOREFRONT = 'project:storefront'
const DESIGN = 'project:design'
const PAYMENTS = 'project:payments'

interface Row {
  id: string; conversationId: string; seq: number; channelId: string | null; sourcePlaces: string[]; createdAt: Date
  role: 'PERSON' | 'AGENT' | 'PLATFORM'; kind: string; body: string; clientMessageId: null; authorId: null; agentId: null
  spoken: false; interrupted: false; withdrawn: false; encouragement: false; operationId: null; turnId: null; queueState: null
}
type Where = Record<string, unknown>
interface Query { where: Where; take: number }

const db = vi.hoisted(() => ({ rows: [] as Row[], segments: [] as Array<{ id: string; firstAt: Date; lastAt: Date }> }))

/** The parts of a Prisma `where` the timeline uses: the conversation, and the cursor's comparisons. */
function matches(row: Row, where: Where): boolean {
  for (const [key, value] of Object.entries(where)) {
    if (key === 'AND') continue // the viewer's narrowing: the code still decides every row with `sees`
    if (key === 'OR') { if (!(value as Where[]).some(w => matches(row, w))) return false; continue }
    const field = (row as unknown as Record<string, unknown>)[key]
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      const lt = (value as { lt: unknown }).lt
      const f = field instanceof Date ? field.getTime() : field
      const l = lt instanceof Date ? lt.getTime() : lt
      if (!((f as number | string) < (l as number | string))) return false
    } else if (field instanceof Date ? field.getTime() !== (value as Date).getTime() : field !== value) return false
  }
  return true
}

function findMany(q: Query): Row[] {
  return db.rows
    .filter(r => matches(r, q.where))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.seq - a.seq || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0))
    .slice(0, q.take)
}

const T0 = Date.UTC(2026, 10, 26, 9, 0, 0)
const counters = new Map<string | null, number>()

function add(id: string, at: number, channelId: string | null, sourcePlaces: string[] = [], kind = 'TEXT', body: unknown = { text: id }): void {
  const seq = (counters.get(channelId) ?? 0) + 1
  counters.set(channelId, seq)
  db.rows.push({
    id, conversationId: 'conv', seq, channelId, sourcePlaces, createdAt: new Date(T0 + at), role: 'AGENT', kind, body: JSON.stringify(body),
    clientMessageId: null, authorId: null, agentId: null, spoken: false, interrupted: false, withdrawn: false, encouragement: false,
    operationId: null, turnId: null, queueState: null,
  })
}

/** What Mia may read; the hidden records are added only when `hidden` is above 0, between and around hers. */
function world(hidden: number): void {
  db.rows = []
  db.segments = []
  counters.clear()
  add('a', 1000, null)
  add('b', 2000, 'design', [DESIGN])
  add('c', 3000, null, [STOREFRONT])
  add('d', 3000, null, [STOREFRONT]) // the same millisecond as c, one after it in its part
  add('e', 4000, 'design', [DESIGN])
  add('f', 5000, null)
  for (let i = 0; i < hidden; i++) {
    add(`pay${i}`, 1500 + i * 1000, 'payments', [PAYMENTS])
    add(`main${i}`, 2500 + i * 1000, null, [PAYMENTS])
    add(`both${i}`, 3000, 'design', [DESIGN, PAYMENTS])
  }
  // Each part numbered in the order written, so a hidden record shifts the numbers of what Mia sees after it.
  const byPart = new Map<string | null, Row[]>()
  for (const row of db.rows) byPart.set(row.channelId, [...(byPart.get(row.channelId) ?? []), row])
  for (const rows of byPart.values()) [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).forEach((row, i) => { row.seq = i + 1 })
}

const channels = new Map([['design', DESIGN], ['payments', PAYMENTS]])
const mia = () => filterFrom(new Set([STOREFRONT, DESIGN, PAYMENTS]), new Set([STOREFRONT, DESIGN]), channels)

async function everything(hidden: number, by: 'cursor' | 'time', limit: number) {
  world(hidden)
  const pages: Awaited<ReturnType<typeof readTimeline>>[] = []
  let page = await readTimeline('conv', { limit }, mia())
  pages.push(page)
  while (page.hasMore) {
    const oldest = page.messages[page.messages.length - 1]!
    page = await readTimeline('conv', by === 'cursor' ? { before: oldest.id, limit } : { beforeMs: oldest.seq, limit }, mia())
    pages.push(page)
  }
  return pages
}

beforeEach(() => world(0))

describe('a person reads one timeline @SC-2281', () => {
  it('merges the parts they may read by time, newest first, a part keeping its own order within a millisecond', async () => {
    const page = await readTimeline('conv', { limit: 50 }, mia())
    expect(page.messages.map(m => m.id)).toEqual(['f', 'e', 'd', 'c', 'b', 'a'])
    expect(page.hasMore).toBe(false)
  })

  it('gives each view its time as its number, and a channel\'s message its channel', async () => {
    const page = await readTimeline('conv', { limit: 50 }, mia())
    const e = page.messages.find(m => m.id === 'e')!
    expect(e.seq).toBe(T0 + 4000)
    expect(e.channelId).toBe('design')
    expect('channelId' in page.messages.find(m => m.id === 'f')!).toBe(false)
  })

  it.each([[1], [2], [4]])('answers every page the same whether 0 or 3 records of each hidden kind exist (limit %i, paged by cursor)', async limit => {
    const none = await everything(0, 'cursor', limit)
    const some = await everything(3, 'cursor', limit)
    expect(some).toEqual(none)
    expect(none.flatMap(p => p.messages.map(m => m.id))).toEqual(['f', 'e', 'd', 'c', 'b', 'a'])
  })

  it.each([[1], [2], [3]])('answers every page the same whether 0 or 3 hidden records exist, paged by time as a 1.5 client does (limit %i)', async limit => {
    const none = await everything(0, 'time', limit)
    const some = await everything(3, 'time', limit)
    expect(some).toEqual(none)
    // Paged by a time, no record is skipped: a page never ends between c and d.
    expect(none.flatMap(p => p.messages.map(m => m.id))).toEqual(['f', 'e', 'd', 'c', 'b', 'a'])
  })

  it('answers a cursor naming a record hidden from the viewer exactly as one naming nothing', async () => {
    world(3)
    const hidden = await readTimeline('conv', { before: 'pay0', limit: 2 }, mia()).catch((e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    const unknown = await readTimeline('conv', { before: 'nothing-here', limit: 2 }, mia()).catch((e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    const mainHidden = await readTimeline('conv', { before: 'main0', limit: 2 }, mia()).catch((e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    expect(hidden).toEqual([404, NOT_IN_YOUR_TIMELINE])
    expect(unknown).toEqual(hidden)
    expect(mainHidden).toEqual(hidden)
  })

  it('names a summary\'s span by its times, never by the numbers whose gap would count what it folds', async () => {
    db.segments = [{ id: 'seg1', firstAt: new Date(T0 + 1000), lastAt: new Date(T0 + 3000) }]
    add('sum', 6000, null, [], 'SUMMARISED', { brief: 'b', summary: 's', firstSeq: 1, lastSeq: 9, segmentId: 'seg1' })
    add('old', 7000, null, [], 'SUMMARISED', { brief: 'b', summary: 's', firstSeq: 1, lastSeq: 9 })
    const page = await readTimeline('conv', { limit: 2 }, mia())
    const [old, sum] = page.messages
    expect(sum!.body).toEqual({ brief: 'b', summary: 's', firstSeq: T0 + 1000, lastSeq: T0 + 3000, segmentId: 'seg1' })
    expect(old!.body).toEqual({ brief: 'b', summary: 's' })
  })
})
