// @vitest-environment jsdom
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'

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

import { agentMessage, baseView, renderThread, stopFn, threadHarness, voiceOff, voiceOn } from './conversationThreadHarness'

threadHarness(h)

describe('voice in the conversation', () => {
  it('starts voice from the right button when the box is empty and voice is available @SC-994', () => {
    const start = vi.fn()
    h.voice.start = start
    h.thread.view = { ...baseView, voice: { available: true, unavailableReason: null, holderId: null, startedAt: null } }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Start voice' }))
    expect(start).toHaveBeenCalledWith('c1', { id: 'a1', handle: 'kernel', name: 'Kernel', avatarUrl: null })
  })

  it('shows Mute and End in the pill in voice mode, and the line above the box says the agent is listening @SC-994 @SC-1927', () => {
    h.voice.voice = voiceOn()
    renderThread()
    expect(screen.getByRole('button', { name: 'Mute' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'End the call' })).toBeTruthy()
    expect(screen.getByTestId('voice-line').getAttribute('data-state')).toBe('listening')
    expect(screen.getByTestId('voice-line').textContent).toBe('Kernel is listening')
    expect(screen.queryByTestId('voice-glow')).toBeNull()
    expect(screen.getByTestId('message-pill').getAttribute('data-speaker')).toBe('listening')
  })

  it("in the demo's scripted call, leaves the call's state to its own panel and says only thinking above the box", () => {
    h.voice.say = vi.fn()
    h.voice.voice = voiceOn()
    const { unmount } = renderThread()
    expect(screen.queryByTestId('voice-line')).toBeNull()
    unmount()
    h.thread.running = true
    renderThread()
    expect(screen.getByTestId('live-line')).toBeTruthy()
  })

  it('does not treat another conversation’s voice as voice here @SC-1001', () => {
    h.voice.voice = voiceOn({ conversationId: 'other' })
    renderThread()
    expect(screen.queryByRole('button', { name: 'Mute' })).toBeNull()
    expect(screen.queryByTestId('voice-line')).toBeNull()
  })

  it('shows what the person is saying before it is sent @SC-995 @SC-1921', () => {
    h.voice.voice = voiceOn({ partial: 'book the meeting' })
    renderThread()
    expect(screen.getByTestId('listening-bubble').textContent).toContain('book the meeting')
    // The line says what the agent is doing; the person's own words are their bubble.
    expect(screen.getByTestId('voice-line').textContent).toBe('Kernel is listening')
  })

  it('draws a shown part as a card in voice mode and opens it beside the thread without ending voice @SC-996', () => {
    const end = vi.fn()
    h.voice.end = end
    h.voice.voice = voiceOn({ phase: 'speaking' })
    h.thread.messages = [agentMessage]
    renderThread()
    expect(screen.queryByTestId('shown-inline')).toBeNull()
    const card = screen.getByTestId('shown-card')
    expect(card.textContent).toContain('The three steps')
    fireEvent.click(card)
    const viewer = screen.getByTestId('shown-viewer')
    expect(viewer.textContent).toContain('1. Measure')
    expect(end).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Mute' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('shown-viewer')).toBeNull()
  })

  it('draws the same part inline outside voice mode, without its spoken line @SC-996', () => {
    h.thread.messages = [agentMessage]
    renderThread()
    expect(screen.queryByTestId('shown-card')).toBeNull()
    const inline = screen.getByTestId('shown-inline')
    expect(inline.textContent).toContain('The three steps')
    expect(inline.textContent).toContain('1. Measure')
    expect(inline.textContent).not.toContain('I put the steps')
  })

  it('lays a streaming reply out only to the end of the sentence the voice is revealing @SC-995 @SC-1913', () => {
    const sentence = { index: 0, textStart: 0, textEnd: 12, words: ['Here', 'you', 'go'], wordStartSecs: [0, 0.3, 0.6] }
    h.voice.voice = voiceOn({ phase: 'speaking', reveal: { turnId: 't1', head: { index: 0, elapsed: 0, ended: false }, sentences: [sentence] } })
    h.thread.running = true
    h.thread.stream = { turnId: 't1', text: 'Here you go. Then more.' }
    renderThread()
    expect(screen.getByTestId('streaming-reply').textContent).toBe('Here you go.')
  })

  it('shows nothing of a reply, only its pill, before its first words are heard @SC-995', () => {
    h.voice.voice = voiceOn({ phase: 'speaking', reveal: { turnId: 't1', head: null, sentences: [] } })
    h.thread.running = true
    h.thread.stream = { turnId: 't1', text: 'Here you go.' }
    renderThread()
    expect(screen.queryByTestId('streaming-reply')).toBeNull()
    expect(screen.getByTestId('thinking-pill')).toBeTruthy()
  })

  it('holds back the committed reply too while it is still being spoken @SC-995', () => {
    h.voice.voice = voiceOn({ phase: 'speaking', reveal: { turnId: 't1', head: null, sentences: [] } })
    h.thread.messages = [{ ...agentMessage, body: { text: 'Done.' } }]
    renderThread()
    expect(screen.queryByText('Done.')).toBeNull()
  })

  it('keeps a finished reply’s name line, still thinking, until its voice starts @SC-995', () => {
    h.voice.voice = voiceOn({ phase: 'thinking', reveal: { turnId: 't1', head: null, sentences: [] } })
    h.thread.messages = [{ ...agentMessage, body: { text: 'Done.' } }]
    renderThread()
    expect(screen.getByTestId('thinking-pill').textContent).toBe('Thinking›')
    expect(screen.queryByText('Done.')).toBeNull()
  })

  it('greys the voice button with the reason, and says it on a tap @SC-994 @SC-1911', () => {
    h.thread.view = { ...baseView, voice: { available: false, unavailableReason: 'Kernel has no voice.', holderId: null, startedAt: null } }
    renderThread()
    const button = screen.getByRole('button', { name: /Start voice/ })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.mouseEnter(button)
    expect(screen.getByTestId('tooltip').textContent).toBe('Kernel has no voice.')
    fireEvent.click(button)
    expect(screen.getByTestId('attention-text').textContent).toBe('Kernel has no voice.')
    expect(h.voice.start).not.toHaveBeenCalled()
  })

  it('greys it on a page that is not secure, saying voice needs https or this computer', () => {
    h.securePage = false
    h.thread.view = { ...baseView, voice: { available: true, unavailableReason: null, holderId: null, startedAt: null } }
    renderThread()
    const button = screen.getByRole('button', { name: /Start voice/ })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(screen.getByTestId('attention-text').textContent).toMatch(/need a secure page: open HQ over https, or on this computer at localhost/)
    expect(h.voice.start).not.toHaveBeenCalled()
  })

  it('greys it when someone else holds voice here @SC-994', () => {
    h.thread.view = { ...baseView, voice: { available: true, unavailableReason: null, holderId: 'someone-else', startedAt: '2026-10-16T10:00:00.000Z' } }
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: /Start voice/ }))
    expect(screen.getByTestId('attention-text').textContent).toContain('Someone else is using voice')
  })

  it('offers End, not Stop, in the right slot while a reply runs in a call @SC-997', () => {
    h.voice.voice = voiceOn({ phase: 'speaking' })
    h.thread.running = true
    renderThread()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'End the call' }))
    expect(h.voice.end).toHaveBeenCalled()
    expect(stopFn).not.toHaveBeenCalled()
  })

  it('says the silence warning on the call bar, and why voice ended as a line in the thread with Start voice, never a dialog @SC-1000 @SC-1910', () => {
    h.voice.voice = voiceOn({ warningEndsAt: Date.now() + 15000 })
    renderThread()
    expect(screen.getByTestId('voice-line').textContent).toContain('No one has spoken for a while.')
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()
    h.voice.voice = { ...voiceOff, notice: 'Voice ended after two quiet minutes.', noticeFor: 'c1' }
    renderThread()
    const line = screen.getAllByRole('status').find((el) => el.textContent?.includes('Voice ended after two quiet minutes.'))!
    expect(line).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(within(line).getByRole('button', { name: 'Start voice' }))
    expect(h.voice.start).toHaveBeenCalled()
  })

  it('draws the quiet lines of voice starting and ending, with its length @SC-994', () => {
    h.thread.messages = [
      { id: 'v1', seq: 1, kind: 'VOICE_STARTED', role: 'SYSTEM', turnId: null, createdAt: '2026-10-16T10:00:00.000Z', queueState: 'DELIVERED', body: { byUserId: 'u1' }, spoken: false, interrupted: false },
      { id: 'v2', seq: 2, kind: 'VOICE_ENDED', role: 'SYSTEM', turnId: null, createdAt: '2026-10-16T10:04:00.000Z', queueState: 'DELIVERED', body: { byUserId: 'u1', durationSec: 240, reason: 'no one spoke for two minutes' }, spoken: false, interrupted: false },
    ]
    renderThread()
    expect(screen.getByText(/^Voice · /)).toBeTruthy()
    expect(screen.getByText('Voice ended · 4 min · no one spoke for two minutes')).toBeTruthy()
  })
})

describe('an interrupted reply with nothing heard @SC-997', () => {
  it('shows only the stopped line, no empty bubble text', () => {
    h.thread.messages = [{ ...agentMessage, body: { text: '' }, interrupted: true }]
    renderThread()
    expect(screen.getByText('You stopped it before it answered.')).toBeTruthy()
  })
})
