// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ConversationPartsView } from '@agenthix/core'
import type { ConversationMessageView } from '../../../../shared/conversations/protocol'

const h = vi.hoisted(() => ({
  parts: undefined as unknown,
  partsError: null as unknown,
  header: undefined as unknown,
  view: undefined as unknown,
  refetch: vi.fn(),
  handlers: new Map<string, Set<(a?: unknown) => void>>(),
  removed: [] as unknown[],
  reset: [] as string[],
  held: ['operations/get-conversation', 'operations/get-conversation-parts', 'operations/get-conversation-header', 'operations/get-conversation-artefacts', 'operations/get-conversation-attachments'],
  invalidated: 0,
}))
vi.mock('wasp/client/operations', () => { const op = (name: string) => ({ name, queryCacheKey: [name] }); return {
  getConversation: op('operations/get-conversation'),
  getConversationParts: op('operations/get-conversation-parts'),
  getConversationHeader: op('operations/get-conversation-header'),
  getSharePreview: op('operations/get-share-preview'),
  queryClientInitialized: Promise.resolve({
    removeQueries: (f: unknown) => { h.removed.push(f) },
    resetQueries: async ({ predicate }: { predicate: (q: { queryKey: unknown[] }) => boolean }) => {
      for (const name of h.held) for (const id of ['c1', 'c2']) if (predicate({ queryKey: [name, { conversationId: id }] })) h.reset.push(`${name} ${id}`)
    },
    invalidateQueries: async () => { h.invalidated += 1 },
  }),
  useQuery: (q: { name: string }) => (q.name === 'operations/get-conversation-parts' ? { data: h.parts, error: h.partsError, refetch: h.refetch }
    : q.name === 'operations/get-conversation' ? { data: h.view, error: null } : { data: h.header }),
} })
vi.mock('wasp/client/webSocket', () => ({
  useSocket: () => ({
    socket: {
      on: (e: string, fn: (a?: unknown) => void) => { h.handlers.set(e, (h.handlers.get(e) ?? new Set()).add(fn)) },
      off: (e: string, fn: (a?: unknown) => void) => { h.handlers.get(e)?.delete(fn) },
    },
  }),
}))

import { useConversationParts } from '../useConversationParts'

const payments = { kind: 'place' as const, channelId: 'ch-1', place: 'project:p2', name: 'Payments', people: ['sam'] }
const withPayments: ConversationPartsView = { parts: [{ kind: 'main' }, payments, { kind: 'private', channelId: null }], choose: true }
const mainOnly: ConversationPartsView = { parts: [{ kind: 'main' }], choose: false }

function msg(id: string, over: Partial<ConversationMessageView> & { channelId?: string } = {}): ConversationMessageView {
  return { id, seq: 1, role: 'PERSON', authorId: 'sam', agentId: null, kind: 'TEXT', body: { text: id }, createdAt: '2026-11-26T10:00:00.000Z', ...over } as ConversationMessageView
}

beforeEach(() => {
  h.parts = withPayments
  h.partsError = null
  h.header = { others: [{ kind: 'person', id: 'mia', name: 'Mia' }, { kind: 'agent', id: 'k', name: 'Kernel' }] }
  h.view = undefined
  h.refetch.mockReset()
  h.handlers.clear()
  h.removed.length = 0
  h.reset.length = 0
  h.invalidated = 0
})
afterEach(cleanup)

function mount(messages: ConversationMessageView[], onLost = vi.fn(() => 5)) {
  const onRemoved = vi.fn()
  const onChanged = vi.fn()
  const hook = renderHook((p: { messages: ConversationMessageView[] }) => useConversationParts({
    conversationId: 'c1', myId: 'sam', messages: p.messages, agent: { id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }, people: [], onLost, onRemoved, onChanged,
  }), { initialProps: { messages }, wrapper: ({ children }: { children: ReactNode }) => createElement(MemoryRouter, null, children) })
  return { ...hook, onLost, onRemoved, onChanged }
}
const fire = (e: string, payload?: unknown) => { for (const fn of h.handlers.get(e) ?? []) fn(payload) }

describe('a shared conversation\'s parts', () => {
  it('stays where the person last sent until they choose', () => {
    const { result } = mount([msg('a'), msg('b', { channelId: 'ch-1' })])
    expect(result.current.to).toEqual(payments)
    act(() => result.current.setTo({ kind: 'main' }))
    expect(result.current.to).toEqual({ kind: 'main' })
  })

  it('reads the parts again on every event of the room and on a reconnect', () => {
    mount([])
    for (const e of ['conversation:message', 'conversation:turn', 'connect']) for (const fn of h.handlers.get(e) ?? []) fn()
    expect(h.refetch).toHaveBeenCalledTimes(3)
  })

  it('when a place is lost: drops what it held, says why, forgets a preview, and never widens a To: that pointed there', async () => {
    const { result, rerender, onLost } = mount([msg('b', { channelId: 'ch-1' })])
    expect(result.current.to).toEqual(payments)
    const draft = result.current.draftKey
    h.parts = mainOnly
    rerender({ messages: [msg('b', { channelId: 'ch-1' })] })
    expect(onLost).toHaveBeenCalledWith(['ch-1'])
    expect(result.current.lost).toEqual([{ name: 'Payments', at: 5 }])
    expect(result.current.to).toEqual({ kind: 'main' })
    expect(result.current.draftKey).toBe(draft + 1)
    expect(result.current.choose).toBe(false)
    expect(result.current.partOf('ch-1')).toBeNull()
    await act(async () => { await Promise.resolve() })
    expect(h.removed).toEqual([{ queryKey: ['operations/get-share-preview'] }])
    expect(h.reset).toEqual(['operations/get-conversation-artefacts c1', 'operations/get-conversation-attachments c1'])
    expect(h.invalidated).toBe(1)
  })

  it('keeps what was typed when a place it was not meant for is lost', () => {
    const { result, rerender } = mount([msg('a')])
    h.parts = mainOnly
    rerender({ messages: [msg('a')] })
    expect(result.current.draftKey).toBe(0)
  })

  it('names people from ids, the viewer as you and someone no read names as a teammate', () => {
    const { result } = mount([])
    expect(result.current.nameOf('sam')).toBe('you')
    expect(result.current.nameOf('mia')).toBe('Mia')
    expect(result.current.nameOf('gone')).toBe('A teammate')
    expect(result.current.shared).toBe(true)
  })

  it('says nothing of who reads what is typed until the members are known', () => {
    h.header = undefined
    const hook = renderHook(() => useConversationParts({
      conversationId: 'c1', myId: 'sam', messages: [], agent: null,
      people: [{ id: 'sam', name: 'Sam', avatarUrl: null }, { id: 'mia', name: 'Mia', avatarUrl: null }], onLost: vi.fn(() => null),
    }), { wrapper: ({ children }: { children: ReactNode }) => createElement(MemoryRouter, null, children) })
    expect(hook.result.current.shared).toBe(false)
  })

  it('holds Send until the parts are read, unless the conversation is known to be one person\'s', () => {
    h.parts = undefined
    const { result, rerender } = mount([])
    expect(result.current.sendHeld).toBe('reading')
    h.partsError = Object.assign(new Error('HQ did not answer'), { statusCode: 503 })
    rerender({ messages: [] })
    expect(result.current.sendHeld).toBe('failed')
    h.parts = withPayments; h.partsError = null
    rerender({ messages: [] })
    expect(result.current.sendHeld).toBeNull()
    h.parts = undefined; h.header = { others: [{ kind: 'agent', id: 'k', name: 'Kernel' }] }
    rerender({ messages: [] })
    expect(result.current.sendHeld).toBeNull()
  })
})

describe('hq says at once that the person’s access changed (SECURITY)', () => {
  it('reads the parts and the thread again at once when the open conversation is named, and not for another', () => {
    const { onChanged } = mount([])
    fire('conversations:partsChanged', { conversationIds: ['c2'] })
    expect(h.refetch).not.toHaveBeenCalled()
    expect(onChanged).not.toHaveBeenCalled()
    fire('conversations:partsChanged', { conversationIds: ['c0', 'c1'] })
    expect(h.refetch).toHaveBeenCalledTimes(1)
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('drops what its other reads held, keeping its view, parts and header to be read again', async () => {
    mount([])
    fire('conversations:partsChanged', { conversationIds: ['c1'] })
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(h.reset).toEqual(['operations/get-conversation-artefacts c1', 'operations/get-conversation-attachments c1'])
  })

  it('a part lost on that read is dropped at once, as before', () => {
    const { rerender, onLost } = mount([msg('b', { channelId: 'ch-1' })])
    fire('conversations:partsChanged', { conversationIds: ['c1'] })
    h.parts = mainOnly
    rerender({ messages: [msg('b', { channelId: 'ch-1' })] })
    expect(onLost).toHaveBeenCalledWith(['ch-1'])
  })

  it('a 404 on that read means they were removed: everything held of the conversation is dropped, once', async () => {
    const { result, rerender, onRemoved } = mount([msg('b', { channelId: 'ch-1' })])
    expect(result.current.to).toEqual(payments)
    const draft = result.current.draftKey
    fire('conversations:partsChanged', { conversationIds: ['c1'] })
    // React Query keeps the data it had beside the refusal: the screen must not.
    h.partsError = Object.assign(new Error('That conversation was not found.'), { statusCode: 404 })
    rerender({ messages: [msg('b', { channelId: 'ch-1' })] })
    expect(onRemoved).toHaveBeenCalledTimes(1)
    expect(result.current.draftKey).toBe(draft + 1)
    expect(result.current.to).toEqual({ kind: 'main' })
    expect(result.current.lost).toEqual([])
    await act(async () => { await Promise.resolve() })
    const [preview, own] = h.removed as [{ queryKey: unknown[] }, { predicate: (q: { queryKey: unknown[] }) => boolean }]
    expect(preview).toEqual({ queryKey: ['operations/get-share-preview'] })
    // Every read keyed by this conversation goes, its view, parts and header included; another conversation's stays.
    for (const name of h.held) expect(own.predicate({ queryKey: [name, { conversationId: 'c1' }] })).toBe(true)
    expect(own.predicate({ queryKey: ['operations/get-conversation', { conversationId: 'c2' }] })).toBe(false)
    expect(h.invalidated).toBe(1)
    rerender({ messages: [] })
    expect(onRemoved).toHaveBeenCalledTimes(1)
  })

  it('a refusal of a read that never held anything drops nothing (a task’s or never-opened conversation)', () => {
    h.parts = undefined
    h.partsError = Object.assign(new Error('That conversation was not found.'), { statusCode: 404 })
    const { onRemoved } = mount([])
    expect(onRemoved).not.toHaveBeenCalled()
  })

  it('a read that did not answer is not a removal', () => {
    const { rerender, onRemoved } = mount([])
    h.partsError = Object.assign(new Error('HQ did not answer'), { statusCode: 503 })
    rerender({ messages: [] })
    expect(onRemoved).not.toHaveBeenCalled()
  })
})
