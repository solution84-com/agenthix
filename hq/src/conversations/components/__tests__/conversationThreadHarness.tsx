import React from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { ConversationThread } from '../ConversationThread'

/** What a test of the thread holds in `vi.hoisted`, and its mocks read. */
export interface ThreadHarnessState {
  handlers: Map<string, Set<(e: unknown) => void>>
  thread: Record<string, unknown>
  voice: Record<string, unknown>
  securePage: boolean
}

export const agent = { id: 'a1', name: 'Kernel', handle: 'kernel', avatarUrl: null }
export const baseView = {
  id: 'c1', home: 'PERSON', projectId: null, taskId: null, title: 'Budget', status: 'ACTIVE', closedReason: null, agent,
  lastMessageAt: '2026-10-16T10:00:00.000Z', openedById: 'u1', talkingModel: null, activeTurnId: null, waiting: [],
  accessProblem: null, accessOffer: null, canSpeak: true, voice: { available: false, unavailableReason: null, holderId: null, startedAt: null }, people: [], keep: false,
}
export const voiceOff = {
  conversationId: null, agent: null, returnTo: null, phase: 'off', muted: false, partial: '', reveal: null,
  warningEndsAt: null, notice: null, noticeFor: null, outstanding: null,
}
export const stopFn = vi.fn()
export const switchFn = vi.fn()
export const stopOpFn = vi.fn()

/** Sets the thread and voice afresh before each test, and returns what reads them. */
export function threadHarness(h: ThreadHarnessState) {
  beforeEach(() => {
    h.securePage = true
    h.voice = {
      voice: voiceOff, start: vi.fn(), end: vi.fn(), toggleMute: vi.fn(), stopSpeaking: () => false, clearNotice: vi.fn(),
      revealLimit: () => null,
    }
    stopFn.mockReset()
    switchFn.mockReset()
    stopOpFn.mockReset()
    h.thread = {
      view: baseView, viewQuery: { data: undefined, error: null, dataUpdatedAt: 0, refetch: vi.fn() }, loaded: true, messages: [], waiting: [], hasMore: false, loadingOlder: false,
      loadOlder: vi.fn(), stream: null, running: false, nudges: { nudges: [], push: vi.fn(), clear: vi.fn() }, sendError: null, sendAgain: vi.fn(), refetchView: vi.fn(), sending: false,
      send: vi.fn(), stop: stopFn, sendNow: vi.fn(), cancelWaiting: vi.fn(), switchAccess: switchFn,
      activityRows: [], activityLoaded: true, liveLines: {}, answering: false, answerApproval: vi.fn(), stopOperation: stopOpFn,
    }
  })
  afterEach(cleanup)

  const emitted = (event: string, e: unknown) => { for (const fn of h.handlers.get(event) ?? []) fn(e) }
  /** The lines the thread was handed for its foot, in their words. */
  const pushed = () => (h.thread.nudges as { push: { mock: { calls: { text: string }[][] } } }).push.mock.calls.map((c) => c[0]!.text)
  return { emitted, pushed }
}

function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname}{l.search}</output> }
export const threadPage = () => <MemoryRouter><ConversationThread conversationId="c1" listPath="/chat" /><Where /></MemoryRouter>
export const renderThread = () => render(threadPage())

export const row = (over: Record<string, unknown> = {}) => ({
  operationId: 'o1', kind: 'WORKER', title: 'Profile the image pipeline', state: 'RUNNING', word: 'working', boundaryName: 'Shop',
  lines: ['Shop · Measure resize times'], endedHelpers: 0, canStop: true, createdAt: '2026-10-16T10:00:00.000Z', ...over,
})

export const voiceOn = (over: Record<string, unknown> = {}) => ({
  ...voiceOff, conversationId: 'c1', phase: 'listening', returnTo: '/chat/c/c1', agent: { name: 'Kernel', avatarUrl: null }, ...over,
})
const shownReply = 'Here you go.\n\n:::shown The three steps\n> I put the steps in the thread.\n1. Measure\n2. Fix\n:::\n\nAnything else?'
export const agentMessage = { id: 'm2', seq: 2, kind: 'TEXT', role: 'AGENT', turnId: 't1', createdAt: '2026-10-16T10:01:00.000Z', queueState: 'DELIVERED', body: { text: shownReply }, spoken: false, interrupted: false }
