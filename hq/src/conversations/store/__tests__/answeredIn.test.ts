/**
 * The line in place of an answer names its project as data (`answeredInProject`), only to a viewer who can access that
 * project now: never in a view built without its viewer, given back on a page of the timeline and on a message event
 * per receiver. Sam can access Payments; Mia cannot. Both read the line's words.
 */
import { describe, expect, it, vi } from 'vitest'
import type { ConversationMessage } from '@prisma/client'

const LINE_TEXT = 'Kernel answered in Payments. Only people who can access Payments see it.'

const line = vi.hoisted(() => ({
  id: 'line', conversationId: 'conv', seq: 2, channelId: null, sourcePlaces: [] as string[], createdAt: new Date('2026-11-27T09:00:00Z'),
  role: 'PLATFORM', kind: 'NOTICE', clientMessageId: null, authorId: null, agentId: null, spoken: false, interrupted: false,
  withdrawn: false, encouragement: false, operationId: null, turnId: null, queueState: null,
  body: JSON.stringify({ text: 'Kernel answered in Payments. Only people who can access Payments see it.', answeredInProject: 'payments' }),
}))

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    conversationMessage: {
      findMany: async () => [line],
      findUnique: async ({ where }: { where: { id: string } }) => (where.id === line.id ? line : null),
    },
    conversationSegment: { findMany: async () => [] },
  },
}))
vi.mock('../../sealing', () => ({ sealJson: (v: unknown) => JSON.stringify(v), openJson: (v: string) => JSON.parse(v) }))
vi.mock('../../members/placeAccess', () => ({
  canAccessPlace: async (place: string, userId: string) => userId === 'sam' && place === 'project:payments',
  accessibleAmong: async () => new Set(),
}))

import { toMessageView } from '../messages'
import { readTimeline } from '../timeline'
import { shownAs } from '../timelineEvents'
import { filterFrom } from '../../members/reading'
import { CONVERSATION_SOCKET } from '../../../shared/conversations/protocol'

const row = line as unknown as ConversationMessage
const used = new Set(['project:payments'])
const channels = new Map([['ch-pay', 'project:payments']])
const samSees = filterFrom(used, new Set(['project:payments']), channels)
const miaSees = filterFrom(used, new Set(), channels)

describe('the project a line in place of an answer names @SC-2280', () => {
  it('is in no view built without its viewer', () => {
    expect(toMessageView(row).body).toEqual({ text: LINE_TEXT })
  })

  it('is given on a page of the timeline to a viewer who can access the project, and to no one else', async () => {
    const sam = await readTimeline('conv', { limit: 10 }, samSees)
    const mia = await readTimeline('conv', { limit: 10 }, miaSees)
    expect(sam.messages[0]!.body).toEqual({ text: LINE_TEXT, answeredInProject: 'payments' })
    expect(mia.messages[0]!.body).toEqual({ text: LINE_TEXT })
  })

  it('is given on its message event to each receiver who can access the project, and to no one else', async () => {
    const event = { conversationId: 'conv', message: toMessageView(row) }
    const shown = await shownAs('conv', CONVERSATION_SOCKET.message, event)
    const toSam = (await shown!('sam')) as typeof event
    const toMia = (await shown!('mia')) as typeof event
    expect(toSam.message.body).toEqual({ text: LINE_TEXT, answeredInProject: 'payments' })
    expect(toMia.message.body).toEqual({ text: LINE_TEXT })
    expect(JSON.stringify(toMia)).not.toContain('payments"')
  })

  it('leaves every other message as it was, unread', async () => {
    const other = { ...toMessageView(row), id: 'm9', role: 'AGENT', kind: 'TEXT', body: { text: 'hi' } } as never
    const shown = await shownAs('conv', CONVERSATION_SOCKET.message, { conversationId: 'conv', message: other })
    expect(((await shown!('mia')) as { message: { body: unknown } }).message.body).toEqual({ text: 'hi' })
  })
})
