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

import { baseView, renderThread, stopFn, switchFn, threadHarness, threadPage } from './conversationThreadHarness'
import { typeInto } from './messageFieldHelpers'

threadHarness(h)

describe('a conversation on screen @SC-1004 @SC-1933', () => {
  it('in an agent conversation, the box asks its person to mention an agent to step in', () => {
    h.thread.view = { ...baseView, agentConversation: true }
    renderThread()
    expect(screen.getByLabelText('Mention an agent to step in…')).toBeTruthy()
    expect(screen.queryByLabelText('Message Kernel…')).toBeNull()
  })

  it('has a message box under the thread @SC-1007', () => {
    renderThread()
    expect(screen.getByLabelText('Message Kernel…')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
  })

  it('puts the title first in the header, with who leads on its line, and the model as its own chip in the box @SC-1007', () => {
    renderThread()
    const header = screen.getByTestId('conversation-header')
    expect(header.querySelector('h1')?.textContent).toBe('Budget')
    expect(header.textContent).toContain('Kernel')
    expect(screen.queryByTestId('conversation-model-row')).toBeNull()
    expect(header.querySelector('[data-testid="model-picker-for"]')).toBeNull()
    expect(screen.getByTestId('message-actions').querySelector('[data-testid="model-picker-for"]')?.textContent).toBe('c1')
    // ＋ adds a photo or file (improvement 15); a pointer that hovers has no camera to offer.
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('menuitem', { name: /^Photo or file/ })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /Take a photo/ })).toBeNull()
  })

  it('offers no places to add, in the header or a strip of their own: places are asked for (adr-0207) @SC-1441', () => {
    renderThread()
    expect(screen.queryByTestId('conversation-places')).toBeNull()
    expect(screen.queryByTestId('conversation-places-strip')).toBeNull()
  })

  it('has no model picker where the person cannot write @SC-1007', () => {
    h.thread.view = { ...baseView, canSpeak: false }
    renderThread()
    expect(screen.queryByTestId('model-picker-for')).toBeNull()
  })

  it('shows Thinking in the name line, the live line above the box, and Stop while a reply runs, and Stop stops it @SC-1005', () => {
    h.thread.running = true
    renderThread()
    expect(screen.getByTestId('thinking-pill').textContent).toBe('Thinking›')
    expect(screen.getByTestId('live-line').textContent).toBe('Kernel is thinking0 s')
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(stopFn).toHaveBeenCalledTimes(1)
  })

  it('streams the words under the pill, in the same block, with no Copy until the turn ends', () => {
    h.thread.running = true
    h.thread.stream = { turnId: 't1', text: 'Let me look' }
    renderThread()
    expect(screen.getByTestId('streaming-reply').textContent).toContain('Let me look')
    expect(screen.getAllByTestId('agent-block')).toHaveLength(1)
    expect(screen.queryByTestId('reply-actions')).toBeNull()
    // Writing is seen in the thread itself: the line above the box says nothing then.
    expect(screen.queryByTestId('live-line')).toBeNull()
  })

  it('greys the message box on a closed conversation: the tooltip says why, a press gives the way to start a new one with the agent @SC-943 @SC-1911', () => {
    h.thread.view = { ...baseView, status: 'CLOSED', closedReason: 'PROJECT_DELETED' }
    renderThread()
    const pill = screen.getByTestId('message-pill')
    expect(pill.getAttribute('aria-disabled')).toBe('true')
    fireEvent.mouseEnter(pill)
    expect(screen.getByTestId('tooltip').textContent).toBe('This conversation is closed')
    fireEvent.click(pill)
    expect(screen.getByTestId('attention-text').textContent).toContain('its project was deleted')
    fireEvent.click(screen.getByRole('button', { name: /Start a new conversation with this agent/ }))
    expect(screen.getByTestId('where').textContent).toBe('/chat?agent=a1')
  })

  it('says it is read-only to someone who may read but not write', () => {
    h.thread.view = { ...baseView, canSpeak: false }
    renderThread()
    expect(screen.queryByLabelText('Message Kernel…')).toBeNull()
    expect(screen.getByText('You can read this conversation but not write in it.')).toBeTruthy()
  })

  it('offers the next access when the current one stopped being usable, and switches on the person\'s say @SC-952', () => {
    h.thread.view = { ...baseView, accessProblem: 'The organisation\'s key was removed.', accessOffer: { label: 'your own key' } }
    renderThread()
    fireEvent.click(screen.getByTestId('message-pill'))
    expect(screen.getByTestId('attention-text').textContent).toContain('The organisation\'s key was removed.')
    fireEvent.click(screen.getByRole('button', { name: 'Switch to your own key' }))
    expect(switchFn).toHaveBeenCalledTimes(1)
  })

  it('says a conversation that cannot be answered by greying its box, not by a band beside it @SC-952 @SC-1911', () => {
    h.thread.view = { ...baseView, accessProblem: 'No model provider is working. An organisation admin can add one, or fix the one there is, under Manage organisation › AI, under Your providers.' }
    renderThread()
    const pill = screen.getByTestId('message-pill')
    fireEvent.mouseEnter(pill)
    expect(screen.getByTestId('tooltip').textContent).toContain('No model provider is working.')
    fireEvent.click(pill)
    expect(screen.getByTestId('attention-text').textContent).toContain('An administrator has been told.')
    expect(screen.queryByTestId('access-line')).toBeNull()
  })

  it('leaves the problem to the failed turn\'s own words, and keeps the box, once a reply has failed on it @SC-952', () => {
    h.thread.view = { ...baseView, accessProblem: 'Anthropic is not working. An organisation admin has been told.', accessOffer: { label: 'OpenRouter' } }
    h.thread.messages = [
      { id: 'p1', seq: 1, role: 'PERSON', authorId: 'u1', agentId: null, kind: 'TEXT', body: { text: 'Summarise it' }, turnId: 't1', createdAt: '2026-10-16T10:00:00.000Z' },
      { id: 'f1', seq: 2, role: 'AGENT', authorId: null, agentId: 'a1', kind: 'FAILED', body: { reason: 'Anthropic refused the key HQ uses. An organisation admin can check it under Manage organisation › AI, under Your providers.' }, turnId: 't1', createdAt: '2026-10-16T10:00:01.000Z' },
    ]
    renderThread()
    expect(screen.queryByTestId('access-line')).toBeNull()
    expect(screen.getByLabelText('Message Kernel…')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to OpenRouter' }))
    expect(switchFn).toHaveBeenCalledTimes(1)
  })

  it('sends the person\'s message again on Try again @SC-1005', () => {
    h.thread.messages = [
      { id: 'p1', seq: 1, role: 'PERSON', authorId: 'u1', agentId: null, kind: 'TEXT', body: { text: 'Summarise it' }, turnId: 't1', createdAt: '2026-10-16T10:00:00.000Z' },
      { id: 'f1', seq: 2, role: 'AGENT', authorId: null, agentId: 'a1', kind: 'FAILED', body: { reason: 'Anthropic could not answer. Try again.' }, turnId: 't1', createdAt: '2026-10-16T10:00:01.000Z' },
    ]
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.thread.sendAgain).toHaveBeenCalledWith({ text: 'Summarise it', comments: [] })
  })

  it('shows the reason of a refused action as a line after the last message, with Try again, never a dialog @SC-1012', () => {
    const retry = vi.fn()
    const clear = vi.fn()
    h.thread.nudges = { nudges: [{ key: 'stop', text: 'The reply was not stopped: This conversation is closed.', retry }], push: vi.fn(), clear }
    renderThread()
    const line = screen.getByText('The reply was not stopped: This conversation is closed.')
    expect(line.getAttribute('role')).toBe('status')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
    expect(clear).toHaveBeenCalledWith('stop')
  })

  it('keeps a message not sent in the box, "Not sent", with Send again (decision 2)', () => {
    const { rerender } = renderThread()
    typeInto('Message Kernel…', 'How far along is it?')
    h.thread.sendError = 'HQ did not answer.'
    rerender(threadPage())
    const slot = screen.getByTestId('message-box-slot')
    expect(slot.textContent).toContain('Not sent: HQ did not answer.')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Send again' })).toBeTruthy()
  })

  it('says the conversation could not be read in place of it, with Try again, when nothing of it is held', () => {
    const refetch = vi.fn()
    h.thread.view = undefined
    h.thread.viewQuery = { data: undefined, error: new Error('down'), dataUpdatedAt: 0, refetch }
    renderThread()
    expect(screen.getByText('The conversation could not be read')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('keeps the thread on screen when a re-read of it fails', () => {
    h.thread.viewQuery = { data: baseView, error: new Error('down'), dataUpdatedAt: Date.now(), refetch: vi.fn() }
    renderThread()
    expect(screen.getByLabelText('Message Kernel…')).toBeTruthy()
    expect(screen.queryByText('The conversation could not be read')).toBeNull()
  })
})

describe('removed from the conversation while it is open (SECURITY)', () => {
  it('shows nothing of it once removed: no message, no box, only why', () => {
    h.thread = { ...h.thread, removed: true, messages: [{ id: 'm1', seq: 1, kind: 'TEXT', role: 'PERSON', authorId: 'u1', createdAt: '2026-10-16T10:00:00.000Z', queueState: 'DELIVERED', body: { text: 'a secret plan' }, spoken: false, interrupted: false }] }
    renderThread()
    expect(screen.getByText('You are no longer in this conversation, so nothing of it is shown.')).toBeTruthy()
    expect(screen.queryByText('a secret plan')).toBeNull()
    expect(screen.queryByLabelText('Message Kernel…')).toBeNull()
  })
})
