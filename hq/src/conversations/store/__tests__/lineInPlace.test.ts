/**
 * The line in place of an answer is written only for a request the main conversation shows (the unit's collaboration
 * spec, section 5, *Accepted traces*; plan task 7.38): anything else the router moves out of the main conversation
 * leaves no sign for a member who cannot read where it went.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {},
}))
vi.mock('../../sealing', () => ({ sealJson: (v: unknown) => JSON.stringify(v), openJson: (v: string) => JSON.parse(v) }))

import { PAYMENTS, world } from './placementWorld'

const mainLines = (w: ReturnType<typeof world>) => w.messages.filter(m => m.channelId === null && m.role === 'PLATFORM')

describe('the line in place of an answer needs a request the main conversation shows @SC-2280', () => {
  it('a reply moved out with no request taken by its turn leaves no line', async () => {
    const w = world()
    const written = await w.write({ turnId: 'turn-1', alsoFrom: [PAYMENTS], onlyFrom: true, body: { text: 'Refund 4411 was paid twice' } })
    expect(w.messages[0]).toMatchObject({ channelId: `ch-${PAYMENTS}` })
    expect(written.line).toBeUndefined()
    expect(mainLines(w)).toEqual([])
  })

  it('a reply moved out by a writer that names no turn leaves no line', async () => {
    const w = world()
    await w.write({ alsoFrom: [PAYMENTS], onlyFrom: true })
    expect(mainLines(w)).toEqual([])
  })

  it('a reply to cards (a report: its turn took no person\'s words) leaves no line', async () => {
    const w = world()
    w.operations['op-1'] = { sourcePlaces: [PAYMENTS], turnId: null, channelId: null }
    await w.write({ role: 'PLATFORM', kind: 'RESULT', operationId: 'op-1', turnId: 'turn-report', body: { title: 'r', summary: 's' } as never })
    await w.write({ turnId: 'turn-report', alsoFrom: [PAYMENTS], onlyFrom: true, body: { text: 'Done' } })
    expect(mainLines(w)).toEqual([])
  })

  it('a result of work whose turn took no main-conversation request leaves no line', async () => {
    const w = world()
    w.operations['op-2'] = { sourcePlaces: [PAYMENTS], turnId: 'turn-continuation', channelId: null }
    await w.write({ role: 'PLATFORM', kind: 'RESULT', operationId: 'op-2', body: { title: 'r', summary: 's' } as never })
    expect(w.messages.find(m => m.kind === 'RESULT')).toMatchObject({ channelId: `ch-${PAYMENTS}` })
    expect(mainLines(w)).toEqual([])
  })

  it('a request sent to the channel is not one the main conversation shows', async () => {
    const w = world()
    await w.write({ alsoFrom: [PAYMENTS], onlyFrom: true })
    const channelId = w.channels[0]!.id
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-2', channelId, body: { text: 'and last month?' } })
    w.operations['op-3'] = { sourcePlaces: [PAYMENTS], turnId: 'turn-2', channelId: null }
    await w.write({ role: 'PLATFORM', kind: 'RESULT', operationId: 'op-3', body: { title: 'r', summary: 's' } as never })
    expect(mainLines(w)).toEqual([])
  })

  it('the line is labelled as its request, so it hides wherever the request hides', async () => {
    const w = world({ sam: ['storefront', 'payments', 'lab'], mia: ['storefront', 'lab'] })
    // A request carrying a comment from Lab: everyone can access Lab, so it shows in the main conversation.
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-3', alsoFrom: ['project:lab'], body: { text: 'about this comment' } })
    await w.write({ turnId: 'turn-3', alsoFrom: [PAYMENTS], onlyFrom: true, body: { text: 'Refund 4411' } })
    const line = mainLines(w)[0]!
    expect(line.sourcePlaces).toEqual(['project:lab'])
    expect(line.body).not.toContain('4411')
  })
})
