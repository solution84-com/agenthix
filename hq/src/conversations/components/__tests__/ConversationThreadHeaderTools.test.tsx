// @vitest-environment jsdom
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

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

import { MemoryRouter } from 'react-router'
import { ToastHost } from '@agenthix/ui/attention'
import { ConversationThread } from '../ConversationThread'
import { baseView, renderThread, threadHarness } from './conversationThreadHarness'

const { emitted, pushed } = threadHarness(h)

describe('the header\'s tools', () => {
  it('offers Delete to the one who opened the conversation, and opens the confirm @SC-975', () => {
    renderThread()
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }))
    expect(screen.getByTestId('delete-confirm')).toBeTruthy()
  })

  it('has Summarise now in the conversation\'s menu, and it summarises this conversation @SC-983', async () => {
    h.summarise.mockResolvedValue(undefined)
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /^Summarise now/ }))
    expect(h.summarise).toHaveBeenCalledWith({ conversationId: 'c1' })
  })

  it('keeps the conversation out of archiving from its menu, for the one who opened it @SC-974', () => {
    h.keep.mockResolvedValue(undefined)
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Keep it/ }))
    expect(h.keep).toHaveBeenCalledWith({ conversationId: 'c1', keep: true })
  })

  it('says Keep it worked with a toast, since the menu closes on it', async () => {
    h.keep.mockResolvedValue(undefined)
    render(<MemoryRouter><ConversationThread conversationId="c1" listPath="/chat" /><ToastHost /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Keep it/ }))
    expect((await screen.findByTestId('toast')).textContent).toBe('Kept out of archiving')
  })

  it('returns at once and shows Summarising… in the thread until the marker arrives over the socket @SC-983', async () => {
    h.summarise.mockResolvedValue(undefined)
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /^Summarise now/ }))
    expect((await screen.findByTestId('summarising')).textContent).toContain('Summarising…')
    act(() => emitted('conversation:message', { conversationId: 'c1', message: { kind: 'SUMMARISED', role: 'PLATFORM' } }))
    expect(screen.queryByTestId('summarising')).toBeNull()
  })

  it('shows why when the summary fails after it started @SC-983', async () => {
    h.summarise.mockResolvedValue(undefined)
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /^Summarise now/ }))
    await screen.findByTestId('summarising')
    act(() => emitted('conversation:summarise', { conversationId: 'c1', state: 'failed', reason: 'Could not summarise just now.' }))
    expect(screen.queryByTestId('summarising')).toBeNull()
    expect(pushed()).toContain('The conversation was not summarised: Could not summarise just now.')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says why when Summarise now is refused @SC-983', async () => {
    h.summarise.mockRejectedValue(new Error('There is nothing to summarise yet'))
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /^Summarise now/ }))
    await vi.waitFor(() => expect(pushed()).toContain('The conversation was not summarised: There is nothing to summarise yet'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('has no Summarise now where the person cannot write or the conversation is closed, but still Runs @SC-983', () => {
    h.thread.view = { ...baseView, canSpeak: false }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    expect(screen.queryByRole('menuitem', { name: /^Summarise now/ })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Runs' })).toBeTruthy()
    cleanup()
    h.thread.view = { ...baseView, status: 'CLOSED', closedReason: 'PROJECT_DELETED' }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    expect(screen.queryByRole('menuitem', { name: /^Summarise now/ })).toBeNull()
  })

  it('gives Delete, Archive and Rename by the conversation’s own admin role once the header is read, not by who opened it', () => {
    const header = (role: 'ADMIN' | 'MEMBER') => ({
      title: 'Budget', home: { kind: 'space', personId: 'u1', name: 'Sam', yours: true }, others: [{ kind: 'agent', id: 'a1', name: 'Kernel', avatarUrl: null }],
      peopleOnly: false, role, mayChangeHome: role === 'ADMIN', counts: { artefacts: 0, photosAndFiles: 0 },
    })
    try {
      h.header = header('MEMBER')
      renderThread()
      fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
      expect(screen.queryByRole('menuitem', { name: 'Delete…' })).toBeNull()
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBeNull()
      expect(screen.queryByRole('menuitem', { name: 'Change home' })).toBeNull()
      expect(screen.getByRole('menuitem', { name: /^Members/ })).toBeTruthy()
      cleanup()
      h.header = header('ADMIN')
      h.thread.view = { ...baseView, openedById: 'someone-else' }
      renderThread()
      fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
      expect(screen.getByRole('menuitem', { name: 'Delete…' })).toBeTruthy()
      expect(screen.getByRole('menuitem', { name: 'Archive' })).toBeTruthy()
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeTruthy()
      expect(screen.getByRole('menuitem', { name: 'Change home' })).toBeTruthy()
      expect(screen.getByTestId('conversation-header-line').textContent).toBe('Your space · Kernel')
    } finally {
      h.header = undefined
    }
  })

  it('offers no Delete or Archive to anyone else @SC-975', () => {
    h.thread.view = { ...baseView, openedById: 'someone-else' }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    expect(screen.queryByRole('menuitem', { name: 'Delete…' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBeNull()
  })

  it('archives from the menu for the one who opened it, without a confirm @SC-974', async () => {
    h.archive.mockResolvedValue(undefined)
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))
    await vi.waitFor(() => expect(h.archive).toHaveBeenCalledWith({ conversationId: 'c1' }))
    expect(screen.queryByTestId('delete-confirm')).toBeNull()
  })

  it('offers Rename to anyone who may write in an open conversation, and opens its dialog', () => {
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Budget')
    cleanup()
    h.thread.view = { ...baseView, openedById: 'someone-else' }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeTruthy()
    cleanup()
    h.thread.view = { ...baseView, canSpeak: false }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBeNull()
  })
})
