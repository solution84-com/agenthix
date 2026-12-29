// @vitest-environment jsdom
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({
  // Every listener of each event: the thread and its artefacts both hear a new message.
  handlers: new Map<string, Set<(e: unknown) => void>>(),
  thread: {} as Record<string, unknown>,
  voice: {} as Record<string, unknown>,
  summarise: vi.fn(),
  keep: vi.fn(),
  archive: vi.fn(),
  securePage: true,
  // The header's one read, when a test gives one.
  header: undefined as unknown,
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/webSocket', () => ({
  useSocket: () => ({
    socket: {
      on: (event: string, fn: (e: unknown) => void) => { h.handlers.set(event, (h.handlers.get(event) ?? new Set()).add(fn)) },
      off: (event: string, fn: (e: unknown) => void) => { h.handlers.get(event)?.delete(fn) },
      emit: () => {},
    },
  }),
}))
vi.mock('../../../computers/pages/ConversationComputerLine', () => ({ ConversationComputerLine: () => null }))
vi.mock('wasp/client/operations', () => ({
  // The header's one read (members spec): none here, so the conversation's own view stands in.
  getConversationHeader: 'getConversationHeader',
  getConversationArtefacts: 'getConversationArtefacts',
  getDemoInfo: 'getDemoInfo',
  useQuery: (q: unknown) => (q === 'getConversationHeader' && h.header ? { data: h.header, error: null, isLoading: false } : { data: undefined, error: null, isLoading: true }),
  // The box's photos and files: kept through these, and the model's list read for which models see images.
  useAction: () => vi.fn(),
  shareConversationFile: 'shareConversationFile',
  setConversationModel: 'setConversationModel',
  getModelChoices: 'getModelChoices',
  getFilesNotice: 'getFilesNotice',
  dismissFilesNotice: async () => undefined,
  // The parts of a shared conversation: none here, so the box and thread are as before.
  getConversation: 'getConversation', getConversationParts: 'getConversationParts', getSharePreview: 'getSharePreview',
  getCommentSendWhere: 'getCommentSendWhere', answerMemoryNote: vi.fn(), shareConversationMessage: vi.fn(), queryClientInitialized: new Promise(() => {}),
  getConversationDeletePreview: 'getConversationDeletePreview',
  deleteConversation: vi.fn(),
  summariseConversationNow: (args: unknown) => h.summarise(args),
  setConversationKeep: (args: unknown) => h.keep(args),
  archiveConversation: (args: unknown) => h.archive(args),
  renameConversation: vi.fn(),
  getOperationResult: 'getOperationResult',
  getAnswerFacts: 'getAnswerFacts',
  getReplyVoice: 'getReplyVoice',
  getUserSettings: 'getUserSettings',
  speakAnswer: vi.fn(),
  // Photos and files' tools and list.
  getFeatures: 'getFeatures', getConversationAttachments: 'getConversationAttachments', getProjects: 'getProjects',
  getAttachmentLink: vi.fn(), copyAttachmentTo: vi.fn(), listLocationFiles: 'listLocationFiles', openConversationAttachment: vi.fn(),
  getConversationPlaces: 'getConversationPlaces', getCopyPlaces: 'getCopyPlaces',
  getAssetRequestChange: 'getAssetRequestChange',
}))
// jsdom is not a secure page: it has no microphone, so each test says whether the page has one.
vi.mock('../../../shared/securePage', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../shared/securePage')>(),
  microphonePossible: () => h.securePage,
}))
// The demo's suggestions (ADR-0186) are none here: the demo is off.
vi.mock('../../../demo/lead/useSuggestedPrompts', () => ({ useSuggestedPrompts: () => [] }))
vi.mock('../../../shared/providers/VoiceCallProvider', () => ({ useVoiceCall: () => h.voice }))
vi.mock('../../hooks/useConversationWorkflowRuns', () => ({ useConversationWorkflowRuns: () => [] }))
vi.mock('../../hooks/useConversationThread', () => ({ useConversationThread: () => h.thread }))
vi.mock('../../../agents/profile/AgentProfileCard', () => ({ AgentProfileTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => <i /> }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

vi.mock('../ConversationModelPicker', () => ({
  ConversationModelPicker: ({ conversationId }: { conversationId: string }) => (
    <span data-testid="model-picker-for">{conversationId}</span>
  ),
}))

import { agentMessage, renderThread, row, stopOpFn, threadHarness } from './conversationThreadHarness'

threadHarness(h)

describe('the work bar @SC-1009', () => {
  it('is not there when nothing is live, and the header has no count of work', () => {
    h.thread.activityRows = [row({ operationId: 'o2', state: 'COMPLETED', word: 'completed', canStop: false, lines: [] })]
    renderThread()
    expect(screen.queryByTestId('work-bar')).toBeNull()
    expect(screen.queryByTestId('activity-indicator')).toBeNull()
  })

  it('is the last thing in the thread, inside its scroll, collapsed to one line', () => {
    h.thread.activityRows = [row(), row({ operationId: 'o2' })]
    h.thread.messages = [agentMessage]
    renderThread()
    const scroll = screen.getByTestId('thread-messages')
    const bar = screen.getByTestId('work-bar')
    expect(scroll.contains(bar)).toBe(true)
    expect(bar.parentElement!.lastElementChild).toBe(bar)
    expect(screen.getByTestId('work-bar-heading').textContent).toBe('2 working')
    expect(screen.queryByTestId('work-bar-list')).toBeNull()
  })

  it('opens to a row per work, its live lines and Stop, and Stop stops it', () => {
    h.thread.activityRows = [row({ endedHelpers: 2, runHref: '/runs/r1?session=s1&conversation=c1' })]
    h.thread.liveLines = { o1: { lines: ['Shop · Profile it · Measure resize times'], endedHelpers: 3 } }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: /1 working/ }))
    const list = screen.getByTestId('work-bar-list')
    expect(list.textContent).toContain('Profile the image pipeline · Shop · working')
    expect(list.textContent).toContain('Shop · Profile it · Measure resize times')
    expect(list.textContent).toContain('3 parts done')
    expect(list.textContent).not.toMatch(/helper|worker|operation/i)
    expect(screen.getByRole('link', { name: 'Profile the image pipeline' }).getAttribute('href')).toBe('/runs/r1?session=s1&conversation=c1')
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(stopOpFn).toHaveBeenCalledWith('o1')
  })

  it('offers no Stop to someone who may not stop it', () => {
    h.thread.activityRows = [row({ canStop: false })]
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: /1 working/ }))
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
  })

  it('leaves a request for the okay out: it is its card in the thread, and the strip keeps it in view', () => {
    h.thread.activityRows = [
      row(),
      row({ operationId: 'o2', title: 'Review chapter 1', state: 'WAITING_FOR_APPROVAL', word: 'waiting', request: { what: 'Run "git diff"', reason: 'x', askedBy: 'Kernel' } }),
    ]
    renderThread()
    expect(screen.getByTestId('work-bar-heading').textContent).toBe('1 working')
    fireEvent.click(screen.getByRole('button', { name: /1 working/ }))
    expect(screen.getByTestId('work-bar-list').textContent).not.toContain('git diff')
  })

  it('leaves out a task set for a time: setting it completed it', () => {
    h.thread.activityRows = [row({ kind: 'TASK', state: 'COMPLETED', word: 'completed' })]
    renderThread()
    expect(screen.queryByTestId('work-bar')).toBeNull()
  })

})
