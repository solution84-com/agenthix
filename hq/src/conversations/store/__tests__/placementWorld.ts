/**
 * A conversation's store in memory, for the tests of where hq writes a record and what it labels it with: Sam and Mia
 * in a Storefront conversation with Kernel; only Sam can access Payments. The caller mocks `wasp/server` and sealing.
 */
import { appendMessageIn } from '../messages'
import type { AppendMessageInput } from '../../contract'

export const STOREFRONT = 'project:storefront'
export const PAYMENTS = 'project:payments'

export interface Row { id: string; seq: number; channelId: string | null; sourcePlaces: string[]; role: string; kind: string; body: string; turnId: string | null; operationId: string | null; createdAt: Date }

export function world(members: Record<string, string[]> = { sam: ['storefront', 'payments'], mia: ['storefront'] }) {
  const messages: Row[] = []
  const channels: Array<{ id: string; place: string; lastSeq: number }> = []
  const operations: Record<string, { sourcePlaces: string[]; turnId: string | null; channelId: string | null }> = {}
  let lastSeq = 0
  /** Each time the conversation's `lastMessageAt` was moved: what orders, and dates, every member's inbox row. */
  const moved: Date[] = []
  const tx = {
    $queryRaw: async () => [{ id: 'conv' }],
    conversation: {
      findUniqueOrThrow: async () => ({ home: 'PROJECT', projectId: 'storefront', openedById: 'sam', agentId: 'kernel' }),
      update: async ({ data }: { data: { lastSeq?: unknown; lastMessageAt?: Date } }) => { if (data.lastMessageAt) moved.push(data.lastMessageAt); return { lastSeq: data.lastSeq ? ++lastSeq : lastSeq } },
      updateMany: async () => ({ count: 0 }),
    },
    conversationMessage: {
      findUnique: async () => null,
      findFirst: async ({ where }: { where: { turnId: string } }) => messages.find(m => m.turnId === where.turnId && (m.role === 'PERSON' || m.role === 'PLATFORM')) ?? null,
      findMany: async ({ where }: { where: { turnId: string; role: string; kind: string; channelId: null } }) =>
        messages.filter(m => m.turnId === where.turnId && m.role === where.role && m.kind === where.kind && m.channelId === where.channelId),
      create: async ({ data }: { data: Omit<Row, 'id'> }) => { const row = { ...data, id: `m${messages.length + 1}` }; messages.push(row); return row },
    },
    operation: { findFirst: async ({ where }: { where: { id: string } }) => operations[where.id] ?? null },
    conversationMember: { findMany: async () => Object.keys(members).map(personId => ({ personId })) },
    project: {
      findMany: async ({ where }: { where: { AND: [{ id: { in: string[] } }, { OR: [{ members: { some: { userId: string } } }, unknown] }] } }) =>
        where.AND[0].id.in.filter(id => (members[where.AND[1].OR[0].members.some.userId] ?? []).includes(id)).map(id => ({ id })),
      findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id === 'payments' ? 'Payments' : 'Storefront' }),
    },
    user: { findUnique: async ({ where }: { where: { id: string } }) => ({ displayName: where.id === 'mia' ? 'Mia' : 'Sam' }) },
    agent: { findUnique: async () => ({ name: 'Kernel' }) },
    conversationChannel: {
      findFirst: async ({ where }: { where: { id: string } }) => channels.find(c => c.id === where.id) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) => channels.find(c => c.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => channels.find(c => c.id === where.id)!,
      updateMany: async ({ where }: { where: { id: string } }) => { const c = channels.find(x => x.id === where.id); if (c) c.lastSeq++; return { count: c ? 1 : 0 } },
      upsert: async ({ where }: { where: { conversationId_place: { place: string } } }) => {
        const place = where.conversationId_place.place
        let channel = channels.find(c => c.place === place)
        if (!channel) { channel = { id: `ch-${place}`, place, lastSeq: 0 }; channels.push(channel) }
        return { id: channel.id }
      },
    },
  }
  const write = (input: Partial<AppendMessageInput>) => appendMessageIn(tx as never, { conversationId: 'conv', role: 'AGENT', kind: 'TEXT', body: { text: 'x' }, ...input } as AppendMessageInput)
  return { messages, channels, operations, write, moved }
}

export const texts = (rows: Row[]) => rows.map(r => (JSON.parse(r.body) as { text?: string }).text)


