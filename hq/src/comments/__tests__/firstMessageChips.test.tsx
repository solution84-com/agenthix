// @vitest-environment jsdom
/**
 * Comment chips on a new conversation's first message (comments spec section 6, *Talk about pricing.md in… › New
 * conversation*; plan 6.5): the chips Send to chat put in the box are drawn in the box that starts a conversation and
 * go with its first message, by id, for hq to check as the conversation is created; sent, the box lets them go, and a
 * refused start keeps them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const h = vi.hoisted(() => ({ start: vi.fn() }))
vi.mock('../../demo/lead/useSuggestedPrompts', () => ({ useSuggestedPrompts: () => [] }))
vi.mock('wasp/client/operations', () => ({
  getDemoInfo: 'getDemoInfo', startConversation: 'startConversation', getConversationAgentChoices: 'getConversationAgentChoices',
  listConversationSkills: 'listConversationSkills', listStartSkills: 'listStartSkills', getMyModelAccess: 'getMyModelAccess',
  getCommentSendWhere: 'getCommentSendWhere',
  useAction: () => h.start,
  useQuery: (op: string, _args: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null }
    if (op === 'getMyModelAccess') return { data: { canTalk: true, fix: null, added: { model: false }, isAdmin: true } }
    if (op === 'listStartSkills') return { data: { skills: [] }, isLoading: false }
    if (op === 'getConversationAgentChoices') return { data: [{ id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }], error: null }
    return { data: undefined, error: null }
  },
}))
vi.mock('../../conversations/components/StartModelPicker', () => ({ StartModelPicker: () => null }))
vi.mock('../../conversations/components/AgentPicker', () => ({ AgentPicker: () => null }))
vi.mock('@agenthix/ui/sessions', () => ({ useMentionTarget: () => undefined }))
vi.mock('../../shared/providers/VoiceCallProvider', () => ({ useVoiceCall: () => ({ start: vi.fn(), prepare: () => undefined }) }))

import { NewConversationBox } from '../../conversations/components/NewConversationBox'
import { CommentTrayContext, type CommentTray } from '../commentTray'

function tray(): CommentTray {
  return { comments: [{ id: 'c1', n: 1, name: 'Starter price' }, { id: 'c2', n: 2, name: 'Team row' }], add: vi.fn(), remove: vi.fn(), clear: vi.fn() }
}

function renderBox(t: CommentTray) {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <CommentTrayContext.Provider value={t}>
        <NewConversationBox home="PROJECT" projectId="p1" basePath="/chat" placeholder="Ask your agent…" noAgentsNotice="Add an agent first" />
      </CommentTrayContext.Provider>
    </MemoryRouter>,
  )
}

beforeEach(() => { h.start.mockReset().mockResolvedValue({ conversationId: 'c9', messageId: 'm1' }) })
afterEach(cleanup)

describe('the box that starts a conversation, with comments sent to chat @SC-2257', () => {
  it('draws the chips and sends them with the first message, then lets them go', async () => {
    const t = tray()
    renderBox(t)
    expect(screen.getByText('1 · Starter price')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Ask your agent…'), { target: { value: 'Please look at these' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(h.start).toHaveBeenCalled())
    expect(h.start.mock.calls[0]![0]).toMatchObject({ home: 'PROJECT', projectId: 'p1', text: 'Please look at these', comments: ['c1', 'c2'] })
    await waitFor(() => expect(t.clear).toHaveBeenCalled())
  })

  it('keeps the chips when hq refuses to start it', async () => {
    h.start.mockRejectedValueOnce(Object.assign(new Error('Not everyone this conversation starts with can see these comments. Nothing was started.'), { statusCode: 409 }))
    const t = tray()
    renderBox(t)
    fireEvent.change(screen.getByLabelText('Ask your agent…'), { target: { value: 'Please' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(screen.getByText(/Nothing was started/)).toBeTruthy())
    expect(t.clear).not.toHaveBeenCalled()
    expect(screen.getByText('2 · Team row')).toBeTruthy()
  })

  it('sends no comments without a tray, as before', async () => {
    render(<MemoryRouter><NewConversationBox home="PERSON" basePath="/chat" placeholder="Ask your agent…" noAgentsNotice="x" /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Ask your agent…'), { target: { value: 'hi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(h.start).toHaveBeenCalled())
    expect(h.start.mock.calls[0]![0].comments).toBeUndefined()
  })
})
