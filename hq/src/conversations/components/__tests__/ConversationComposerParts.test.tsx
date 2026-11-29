// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import type { ConversationPartView } from '@agenthix/core'
import type { ConversationView } from '../../../shared/conversations/protocol'

const h = vi.hoisted(() => ({
  box: null as null | { onSend: (text: string) => Promise<boolean>; onFiles?: (files: File[]) => void; sending: boolean; conversationId?: string; dictateRefusal?: unknown },
  mounts: 0,
  upload: vi.fn(),
  tray: null as null | { comments: { id: string; n: number; name: string }[]; clear: ReturnType<typeof vi.fn> },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'sam' } }) }))
vi.mock('wasp/client/operations', () => ({
  getDemoInfo: 'getDemoInfo', getModelChoices: 'getModelChoices', getCommentSendWhere: 'getCommentSendWhere',
  setConversationModel: 'setConversationModel', useAction: () => vi.fn(),
  useQuery: (op: string) => ({ data: op === 'getCommentSendWhere' ? { kind: 'main' } : undefined }),
}))
vi.mock('../../../shared/providers/VoiceCallProvider', () => ({
  useVoiceCall: () => ({ voice: { conversationId: null, phase: 'off', muted: false, partial: '' }, start: vi.fn(), end: vi.fn(), toggleMute: vi.fn(), stopSpeaking: () => false, prepare: vi.fn(), runtime: () => null }),
}))
vi.mock('../../../shared/files/streamUpload', () => ({ uploadAttachment: (...a: unknown[]) => h.upload(...a) }))
vi.mock('../../../comments/commentTray', () => ({ useCommentTray: () => h.tray }))
vi.mock('../../../comments/components/TrayComments', () => ({ TrayComments: () => null }))
vi.mock('../MessageBox', async () => {
  const { useEffect } = await import('react')
  return {
    MessageBox: (p: { onSend: (text: string) => Promise<boolean>; onFiles?: (files: File[]) => void; sending: boolean; conversationId?: string; dictateRefusal?: unknown }) => {
      useEffect(() => { h.mounts += 1 }, [])
      h.box = p
      return null
    },
  }
})
vi.mock('../ConversationModelPicker', () => ({ ConversationModelPicker: () => null }))
vi.mock('../SharedTray', () => ({ SharedTray: () => null }))
vi.mock('../../../demo/lead/useSuggestedPrompts', () => ({ useSuggestedPrompts: () => [] }))

import { ConversationComposer } from '../ConversationComposer'
import { PartsContext, type PartsState } from '../parts/useConversationParts'

const payments: ConversationPartView = { kind: 'place', channelId: 'pay', place: 'project:p2', name: 'Payments', people: ['sam'] }
const view = { agent: { id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }, voice: { holderId: null }, people: [], talkingModel: null } as unknown as ConversationView

function parts(over: Partial<PartsState> = {}): PartsState {
  return {
    conversationId: 'c1', myId: 'sam', parts: [{ kind: 'main' }, payments], choose: true, shared: true, partOf: () => null,
    nameOf: () => 'A teammate', agentName: () => null, others: [], lost: [], to: payments, setTo: vi.fn(), draftKey: 0,
    sourceOf: () => null, agentsOf: () => [], sendHeld: null, ...over,
  }
}
const composer = (p: PartsState, onSend: ReturnType<typeof vi.fn>) => (
  <PartsContext.Provider value={p}>
    <ConversationComposer conversationId="c1" view={view} running={false} sending={false} onSend={onSend as never} onStop={async () => undefined} />
  </PartsContext.Provider>
)

beforeEach(() => {
  h.box = null; h.mounts = 0; h.tray = null
  h.upload.mockReset().mockResolvedValue({ id: 'f1', name: 'shot.png' })
})
afterEach(cleanup)

describe('the message box of a shared conversation', () => {
  it('sends to the part To: names, and adds a file in that part\'s place', async () => {
    const onSend = vi.fn().mockResolvedValue(true)
    render(composer(parts(), onSend))
    act(() => h.box!.onFiles!([new File(['x'], 'shot.png', { type: 'image/png' })]))
    await act(async () => { await h.box!.onSend('break it down by device') })
    expect(h.upload).toHaveBeenCalledWith('c1', expect.any(File), expect.objectContaining({ channel: 'project:p2' }))
    expect(onSend).toHaveBeenCalledWith('break it down by device', undefined, [{ id: 'f1', name: 'shot.png' }], [], { kind: 'place', channelId: 'pay' })
  })

  it('sends to the main conversation with no part named, and adds a file with no place', async () => {
    const onSend = vi.fn().mockResolvedValue(true)
    render(composer(parts({ to: { kind: 'main' } }), onSend))
    act(() => h.box!.onFiles!([new File(['x'], 'shot.png', { type: 'image/png' })]))
    await act(async () => { await h.box!.onSend('Header looks good now.') })
    expect(h.upload.mock.calls[0]![2]).not.toHaveProperty('channel')
    expect(onSend).toHaveBeenCalledWith('Header looks good now.', undefined, [{ id: 'f1', name: 'shot.png' }])
  })

  it('names no part when comments in the tray decide where it goes', async () => {
    h.tray = { comments: [{ id: 'c9', n: 1, name: 'Starter price' }], clear: vi.fn() }
    const onSend = vi.fn().mockResolvedValue(true)
    render(composer(parts(), onSend))
    await act(async () => { await h.box!.onSend('see this') })
    expect(onSend).toHaveBeenCalledWith('see this', undefined, [], ['c9'])
  })

  it('when the part it was written for is lost, empties the box, its files and its comments', async () => {
    h.tray = { comments: [{ id: 'c9', n: 1, name: 'Starter price' }], clear: vi.fn() }
    const onSend = vi.fn().mockResolvedValue(true)
    const { rerender } = render(composer(parts(), onSend))
    act(() => h.box!.onFiles!([new File(['x'], 'shot.png', { type: 'image/png' })]))
    expect(h.mounts).toBe(1)
    rerender(composer(parts({ to: { kind: 'main' }, draftKey: 1 }), onSend))
    await waitFor(() => expect(h.mounts).toBe(2))
    expect(h.tray.clear).toHaveBeenCalled()
    h.tray = null
    rerender(composer(parts({ to: { kind: 'main' }, draftKey: 1 }), onSend))
    await act(async () => { await h.box!.onSend('fresh words') })
    expect(h.upload).not.toHaveBeenCalled()
    expect(onSend).toHaveBeenCalledWith('fresh words', undefined, [])
  })

  it('lets the person dictate in a conversation of several people, and dictated words go where To: names as typed ones do', async () => {
    const onSend = vi.fn().mockResolvedValue(true)
    render(composer(parts({ others: [{ kind: 'person', id: 'mia', name: 'Mia' }] } as Partial<PartsState>), onSend))
    // Dictation writes into the box (MessageBoxDictation.test.tsx); the box's Send is the one way out of it.
    expect(h.box!.dictateRefusal).toBeUndefined()
    expect(h.box!.conversationId).toBe('c1')
    await act(async () => { await h.box!.onSend('Refund the expired card.') })
    expect(onSend).toHaveBeenCalledWith('Refund the expired card.', undefined, [], [], { kind: 'place', channelId: 'pay' })
  })

  it('holds Send while where the message goes is not known yet, and lets it go once it is', () => {
    const onSend = vi.fn().mockResolvedValue(true)
    const { rerender } = render(composer(parts({ sendHeld: 'reading', to: { kind: 'main' } }), onSend))
    expect(h.box!.sending).toBe(true)
    rerender(composer(parts({ sendHeld: null }), onSend))
    expect(h.box!.sending).toBe(false)
  })
})
