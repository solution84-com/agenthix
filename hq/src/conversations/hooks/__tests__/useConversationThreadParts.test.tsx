// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

const h = vi.hoisted(() => {
  const handlers = new Map<string, (e: unknown) => void>()
  return {
    handlers,
    emitted: [] as unknown[][],
    socket: {
      on: (event: string, fn: (e: unknown) => void) => { handlers.set(event, fn) },
      off: (event: string) => { handlers.delete(event) },
      emit: (...args: unknown[]) => { h.emitted.push(args) },
    },
    view: { data: undefined as unknown, error: null as unknown, refetch: vi.fn() },
    activity: { data: undefined as unknown, refetch: vi.fn() },
    answer: vi.fn(),
    cancelOp: vi.fn(),
    getMessages: vi.fn(),
    send: vi.fn(),
    stop: vi.fn(),
    sendNow: vi.fn(),
    cancel: vi.fn(),
  }
})
vi.mock('wasp/client/operations', () => ({
  getConversation: 'getConversation',
  getConversationActivity: 'getConversationActivity',
  useQuery: (q: string) => (q === 'getConversationActivity' ? h.activity : h.view),
  answerConversationApproval: (...a: unknown[]) => h.answer(...a),
  cancelConversationOperation: (...a: unknown[]) => h.cancelOp(...a),
  getConversationMessages: (...a: unknown[]) => h.getMessages(...a),
  sendConversationMessage: (...a: unknown[]) => h.send(...a),
  stopConversationTurn: (...a: unknown[]) => h.stop(...a),
  sendWaitingConversationMessageNow: (...a: unknown[]) => h.sendNow(...a),
  cancelWaitingConversationMessage: (...a: unknown[]) => h.cancel(...a),
  switchConversationAccess: vi.fn(),
}))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: h.socket }) }))
// The quiet retry's policy has its own tests; here a read is tried once, so its failure shows at once.
vi.mock('@agenthix/ui/attention', async (original) => ({
  ...(await original<typeof import('@agenthix/ui/attention')>()),
  retryRead: <T,>(read: () => Promise<T>) => read(),
}))

import { useConversationThread } from '../useConversationThread'
import { useFailureControls } from '../useFailureControls'

function msg(seq: number, over: Partial<ConversationMessageView> = {}): ConversationMessageView {
  return {
    id: `m${seq}`, seq, clientMessageId: null, role: 'PERSON', authorId: 'u1', agentId: null, kind: 'TEXT',
    body: { text: `message ${seq}` }, spoken: false, interrupted: false, operationId: null, turnId: null,
    queueState: null, createdAt: '2026-10-16T10:00:00.000Z', ...over,
  } as ConversationMessageView
}
const view = { id: 'c1', waiting: [] as ConversationMessageView[], activeTurnId: null as string | null }
const fire = (event: string, payload: unknown) => act(() => { h.handlers.get(event)!(payload) })

beforeEach(() => {
  h.handlers.clear()
  h.emitted.length = 0
  h.view.data = view
  h.view.refetch.mockReset().mockResolvedValue(undefined)
  h.activity.data = undefined
  h.activity.refetch.mockReset().mockResolvedValue(undefined)
  h.answer.mockReset().mockResolvedValue({ messageId: 'a1', seq: 9, queued: false, duplicate: false })
  h.cancelOp.mockReset().mockResolvedValue(undefined)
  h.getMessages.mockReset().mockResolvedValue({ messages: [msg(2), msg(1)], hasMore: false })
  h.send.mockReset().mockResolvedValue({ messageId: 'm3', seq: 3, queued: false, duplicate: false })
})
afterEach(cleanup)

async function mounted() {
  const hook = renderHook(() => useConversationThread('c1'))
  await waitFor(() => expect(hook.result.current.loaded).toBe(true))
  return hook
}

describe('a shared conversation\'s parts in the thread', () => {
  it('sends a message to the part chosen, and to the main conversation with no part named', async () => {
    const { result } = await mounted()
    await act(async () => { await result.current.send('break it down by device', undefined, [], [], { kind: 'place', channelId: 'ch-1' }) })
    expect(h.send).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'break it down by device', to: { kind: 'place', channelId: 'ch-1' } }))
    await act(async () => { await result.current.send('Header looks good now.') })
    expect(h.send.mock.calls.at(-1)![0]).not.toHaveProperty('to')
  })

  it('a message sent again to another part is another message', async () => {
    const { result } = await mounted()
    h.send.mockRejectedValueOnce(Object.assign(new Error('That part of the conversation was not found. Nothing was sent.'), { statusCode: 404 }))
    await act(async () => { await result.current.send('same words', undefined, [], [], { kind: 'place', channelId: 'ch-1' }) })
    await act(async () => { await result.current.send('same words') })
    const [first, second] = h.send.mock.calls.slice(-2).map(c => (c[0] as { clientMessageId: string }).clientMessageId)
    expect(first).not.toBe(second)
  })

  it('on a lost channel, drops every record it holds and the reply being written, reads the thread again, and says when it began', async () => {
    h.getMessages.mockResolvedValueOnce({ messages: [msg(3, { channelId: 'ch-1' } as Partial<ConversationMessageView>), msg(2, { channelId: 'ch-1' } as Partial<ConversationMessageView>), msg(1)], hasMore: false })
    const { result } = await mounted()
    fire('conversation:delta', { conversationId: 'c1', turnId: 't9', offset: 0, text: 'Failed payments cluster', channelId: 'ch-1' })
    expect(result.current.stream?.channelId).toBe('ch-1')
    h.getMessages.mockResolvedValueOnce({ messages: [msg(1)], hasMore: false })
    let at: number | null = null
    act(() => { at = result.current.dropParts(['ch-1']) })
    expect(at).toBe(2)
    expect(result.current.stream).toBeNull()
    await waitFor(() => expect(result.current.messages.map(m => m.seq)).toEqual([1]))
    expect(h.view.refetch).toHaveBeenCalled()
  })

  it('drops a page read before the part was lost, when it lands after', async () => {
    const { result } = await mounted()
    let land!: (v: unknown) => void
    h.getMessages.mockImplementationOnce(() => new Promise(r => { land = r }))
    fire('connect', undefined)
    h.getMessages.mockResolvedValueOnce({ messages: [msg(1)], hasMore: false })
    act(() => { result.current.dropParts(['ch-1']) })
    await waitFor(() => expect(result.current.messages.map(m => m.seq)).toEqual([1]))
    await act(async () => { land({ messages: [msg(5, { channelId: 'ch-1' } as Partial<ConversationMessageView>), msg(1)], hasMore: false }) })
    expect(result.current.messages.map(m => m.seq)).toEqual([1])
  })
})

describe('Try again on a reply @SC-1005', () => {
  async function pressed(held: ConversationMessageView[]) {
    h.getMessages.mockResolvedValue({ messages: held, hasMore: false })
    const hook = renderHook(() => {
      const t = useConversationThread('c1')
      return { t, failure: useFailureControls(t.messages, { canSpeak: true, status: 'ACTIVE', accessProblem: null, accessOffer: null } as never, t.sendAgain, vi.fn()) }
    })
    await waitFor(() => expect(hook.result.current.t.loaded).toBe(true))
    await act(async () => { hook.result.current.failure.onTryAgain!('t1') })
    return hook
  }
  const asked = (channelId?: string) => msg(1, { turnId: 't1', ...(channelId && { channelId }) } as Partial<ConversationMessageView>)
  const failed = (channelId?: string) => msg(2, { role: 'AGENT', kind: 'FAILED', body: { reason: 'Busy' }, turnId: 't1', ...(channelId && { channelId }) } as unknown as Partial<ConversationMessageView>)

  it('sends the words to the part they were written in, however often it is pressed', async () => {
    h.send.mockRejectedValueOnce(new Error('HQ did not answer'))
    const { result } = await pressed([failed('own-1'), asked('own-1')])
    expect(h.send).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'message 1', to: { kind: 'place', channelId: 'own-1' } }))
    await act(async () => { result.current.t.nudges.nudges.at(-1)!.retry!() })
    expect(h.send).toHaveBeenCalledTimes(2)
    expect(h.send).toHaveBeenLastCalledWith(expect.objectContaining({ to: { kind: 'place', channelId: 'own-1' } }))
  })

  it('carries the comments the message carried, once each', async () => {
    const withComments = (seq: number, ids: string[]) => msg(seq, { turnId: 't1', body: { text: `message ${seq}`, comments: ids.map(id => ({ id })) } } as unknown as Partial<ConversationMessageView>)
    await pressed([msg(3, { role: 'AGENT', kind: 'FAILED', body: { reason: 'Busy' }, turnId: 't1' } as unknown as Partial<ConversationMessageView>), withComments(2, ['c-1', 'c-2']), withComments(1, ['c-1'])])
    expect([...h.send.mock.calls.at(-1)![0].comments].sort()).toEqual(['c-1', 'c-2'])
  })

  it('names no part for words of the main conversation, though the reply failed in another', async () => {
    await pressed([failed('ch-1'), asked()])
    expect(h.send.mock.calls.at(-1)![0]).toMatchObject({ text: 'message 1' })
    expect(h.send.mock.calls.at(-1)![0]).not.toHaveProperty('to')
  })
})

describe('removed from the conversation while it is open (SECURITY)', () => {
  it('holds nothing of it once dropped: no record, no reply being written, no page read before landing after, no event after', async () => {
    const { result } = await mounted()
    expect(result.current.messages.map(m => m.id)).toEqual(['m1', 'm2'])
    // A page asked for before the removal lands after it.
    let land: (p: unknown) => void = () => {}
    h.getMessages.mockReturnValueOnce(new Promise(r => { land = r }))
    act(() => { void result.current.refreshForAccess() })
    act(() => result.current.dropAll())
    expect(result.current.removed).toBe(true)
    expect(result.current.messages).toEqual([])
    expect(result.current.stream).toBeNull()
    expect(result.current.running).toBe(false)
    await act(async () => { land({ messages: [msg(3)], hasMore: false }) })
    expect(result.current.messages).toEqual([])
    fire('conversation:message', { conversationId: 'c1', message: msg(4) })
    expect(result.current.messages).toEqual([])
  })
})

describe('the person’s access changed (SECURITY)', () => {
  it('replaces what is held with the page hq now gives: a record no longer readable goes at once', async () => {
    const { result } = await mounted()
    expect(result.current.messages.map(m => m.id)).toEqual(['m1', 'm2'])
    h.getMessages.mockResolvedValueOnce({ messages: [msg(1)], hasMore: false })
    await act(async () => { await result.current.refreshForAccess() })
    expect(result.current.messages.map(m => m.id)).toEqual(['m1'])
    expect(result.current.removed).toBe(false)
  })

  it('a refusal of that read means they were removed: nothing is held', async () => {
    const { result } = await mounted()
    h.getMessages.mockRejectedValueOnce(Object.assign(new Error('That conversation was not found.'), { statusCode: 404 }))
    await act(async () => { await result.current.refreshForAccess() })
    expect(result.current.removed).toBe(true)
    expect(result.current.messages).toEqual([])
  })

  it('a read that did not answer keeps what is held', async () => {
    const { result } = await mounted()
    h.getMessages.mockRejectedValueOnce(Object.assign(new Error('HQ did not answer'), { statusCode: 503 }))
    await act(async () => { await result.current.refreshForAccess() })
    expect(result.current.removed).toBe(false)
    expect(result.current.messages.map(m => m.id)).toEqual(['m1', 'm2'])
  })
})
