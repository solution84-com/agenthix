// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ConversationPartView } from '@agenthix/core'
import type { ConversationMessageView } from '../../../../shared/conversations/protocol'

const h = vi.hoisted(() => ({
  answer: vi.fn(),
  share: vi.fn(),
  preview: { data: undefined as unknown, error: null as unknown, refetch: vi.fn() },
  sendWhere: undefined as unknown,
}))
vi.mock('wasp/client/operations', () => ({
  answerMemoryNote: (a: unknown) => h.answer(a),
  shareConversationMessage: (a: unknown) => h.share(a),
  getSharePreview: 'getSharePreview',
  getConversationHeader: 'getConversationHeader',
  getCommentSendWhere: 'getCommentSendWhere',
  useQuery: (q: string) => q === 'getSharePreview' ? h.preview
    : q === 'getConversationHeader' ? { data: { home: { kind: 'project', projectId: 'p1', name: 'Storefront' } } }
    : { data: h.sendWhere },
}))
vi.mock('../../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => <i /> }))

import { READ_FAILURES } from '../../../../shared/testing/readFailures'
import { ThreadNudgesContext } from '../../../hooks/useThreadNudges'
import { threadItems } from '../../../hooks/threadBlocks'
import { PartsContext, type PartsState } from '../useConversationParts'
import { ThreadInParts } from '../ThreadInParts'
import { partNoticeOf } from '../PartNotice'
import { ReadersLine, ToChoice } from '../ToChoice'
import { ShareDialog } from '../ShareDialog'
import { ShareAction } from '../ShareAction'
import { SharedMessage } from '../SharedMessage'
import { InPartContext } from '../PartBlock'

const payments: Extract<ConversationPartView, { kind: 'place' }> = { kind: 'place', channelId: 'ch-1', place: 'project:p2', name: 'Payments', people: ['sam'] }
const own: ConversationPartView = { kind: 'private', channelId: 'own' }

function state(over: Partial<PartsState> = {}): PartsState {
  const parts = over.parts ?? [{ kind: 'main' }, payments, own]
  return {
    conversationId: 'c1', myId: 'sam', parts, choose: true, shared: true,
    partOf: (id) => parts.find(p => p.kind !== 'main' && p.channelId === id) ?? null,
    nameOf: (id) => (id === 'sam' ? 'you' : id === 'mia' ? 'Mia' : 'A teammate'),
    agentName: (id) => (id === 'k' ? 'Kernel' : null),
    others: [{ kind: 'person', id: 'mia', name: 'Mia' }, { kind: 'agent', id: 'k', name: 'Kernel' }, { kind: 'agent', id: 's', name: 'Scout' }],
    lost: [], to: { kind: 'main' }, setTo: vi.fn(), draftKey: 0,
    sourceOf: () => ({ who: 'Kernel', at: '10:27' }), agentsOf: () => ['Kernel'], sendHeld: null,
    ...over,
  }
}

let n = 0
function msg(over: Record<string, unknown>): ConversationMessageView {
  n += 1
  return {
    id: `m${n}`, seq: n, kind: 'TEXT', role: 'PERSON', body: { text: `words ${n}` }, createdAt: '2026-11-26T10:00:00.000Z',
    authorId: 'sam', agentId: null, turnId: null, queueState: 'TAKEN', interrupted: false, operationId: null, ...over,
  } as unknown as ConversationMessageView
}
const notice = (body: Record<string, unknown>, over: Record<string, unknown> = {}) => msg({ kind: 'NOTICE', role: 'PLATFORM', authorId: null, body, ...over })

function thread(messages: ConversationMessageView[], parts: PartsState) {
  const items = threadItems(messages, { liveTurnId: null }).items
  return render(
    <PartsContext.Provider value={parts}>
      <ThreadInParts items={items} render={(item) => item.kind === 'message'
        ? (partNoticeOf(item.message, null) ?? <p>{item.message.kind === 'TEXT' ? item.message.body.text : item.message.kind}</p>)
        : <p>block</p>} />
    </PartsContext.Provider>,
  )
}

beforeEach(() => {
  h.answer.mockReset().mockResolvedValue({ state: 'used', sharedMessageId: 'x' })
  h.share.mockReset().mockResolvedValue({ messageId: 'x', seq: 1, duplicate: false })
  h.preview.data = { text: 'Failed payments cluster on mobile Safari.', from: { kind: 'project', name: 'Payments' }, cannotAccess: [{ personId: 'mia', name: 'Mia' }], filesLeftOut: 0, previewKey: 'k1' }
  h.preview.error = null
  h.preview.refetch.mockReset()
  h.sendWhere = undefined
})
afterEach(cleanup)

describe('the timeline\'s blocks @SC-2280', () => {
  it('marks a block with who reads it, and Reply in sets the box to that part', () => {
    const parts = state()
    thread([msg({ text: 'ask' }), msg({ role: 'AGENT', agentId: 'k', channelId: 'ch-1', body: { text: '£12,400' } })], parts)
    const block = screen.getByTestId('part-block')
    expect(within(block).getByText('Payments only · you and Kernel')).toBeTruthy()
    fireEvent.click(within(block).getByRole('button', { name: 'Reply in Payments' }))
    expect(parts.setTo).toHaveBeenCalledWith(payments)
  })

  it('marks a block holding only a memory note Only you for someone with no To: choice (design review round 2)', () => {
    // As hq answers someone who reads only the main conversation and has not talked in their own channel.
    const noChoice = state({ parts: [{ kind: 'main' }, own], choose: false })
    thread([notice({ text: 'Kernel remembers: plan', memoryNote: { state: 'offered', title: 'Plan', text: 'The team plan costs forty a month.' } }, { channelId: 'own' })], noChoice)
    expect(within(screen.getByTestId('part-block')).getByText('Only you')).toBeTruthy()
    cleanup()
    render(<PartsContext.Provider value={noChoice}><ToChoice fixed={null} /></PartsContext.Provider>)
    expect(screen.queryByTestId('to-choice')).toBeNull()
  })

  it('marks the Only you block, with no Reply in', () => {
    thread([notice({ text: 'Kernel remembers: refunds', memoryNote: { state: 'offered', title: 'Refunds', text: 'Keep refunds out of checkout.' } }, { channelId: 'own' })], state())
    const block = screen.getByTestId('part-block')
    expect(within(block).getByText('Only you')).toBeTruthy()
    expect(within(block).queryByRole('button', { name: /Reply/ })).toBeNull()
    expect(within(block).getByRole('button', { name: 'Use it here' })).toBeTruthy()
  })

  it('shows the line in place of an answer only to someone who cannot read where it was given, by hq’s mark alone', () => {
    const words = 'Kernel answered in Payments. Only people who can access Payments see it.'
    // hq marks the line with its project only for a viewer who can access it: they read the part, so the line is hidden.
    thread([notice({ text: words, answeredInProject: 'p2' })], state())
    expect(screen.queryByTestId('answer-line')).toBeNull()
    cleanup()
    // No mark: the viewer cannot access Payments, even though a part of that name is held.
    thread([notice({ text: words })], state())
    expect(screen.getByTestId('answer-line').textContent).toBe(words)
    cleanup()
    // The mark names another project than the part the viewer reads: the words are never matched.
    thread([notice({ text: words, answeredInProject: 'p9' })], state())
    expect(screen.getByTestId('answer-line').textContent).toBe(words)
  })

  it('names the person a private answer was for, from the id it carries, and draws nothing for that person', () => {
    const line = notice({ text: 'Kernel answered privately.', answeredPrivatelyFor: 'mia' })
    thread([line], state())
    expect(screen.getByTestId('answer-line').textContent).toBe('Kernel answered Mia privately.')
    cleanup()
    thread([line], state({ myId: 'mia' }))
    expect(screen.queryByTestId('answer-line')).toBeNull()
  })

  it('says why where a lost place\'s blocks were, and draws nothing of it; the line in place of an answer stays, as for anyone who cannot access it', () => {
    const line = notice({ text: 'Kernel answered in Payments. Only people who can access Payments see it.' })
    thread([msg({ text: 'ask' }), line], state({ parts: [{ kind: 'main' }], choose: false, lost: [{ name: 'Payments', at: 1 }] }))
    expect(screen.getByTestId('lost-place').textContent).toContain('You no longer have access to Payments')
    expect(screen.getByTestId('answer-line')).toBeTruthy()
    expect(screen.queryByTestId('part-block')).toBeNull()
  })

  it('names the agents hq says read a part, beside its people', () => {
    const parts = state({
      parts: [{ kind: 'main' }, { ...payments, people: ['sam', 'mia'], agents: ['k', 's'] }],
      agentName: (id) => (id === 'k' ? 'Kernel' : id === 's' ? 'Scout' : null),
      agentsOf: () => ['Kernel', 'Scout'],
    })
    thread([msg({ role: 'AGENT', agentId: 'k', channelId: 'ch-1', body: { text: '£12,400' } })], parts)
    expect(within(screen.getByTestId('part-block')).getByText('Payments only · you, Mia, Kernel and Scout')).toBeTruthy()
  })
})

describe('the memory note', () => {
  it('Use it here answers the note; once used it says what was chosen and offers nothing', async () => {
    thread([notice({ text: 'x', memoryNote: { state: 'offered', title: 'T', text: 'Keep refunds out.' } }, { channelId: 'own' })], state())
    fireEvent.click(screen.getByRole('button', { name: 'Use it here' }))
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ conversationId: 'c1', messageId: expect.any(String), answer: 'use' }))
    cleanup()
    thread([notice({ text: 'x', memoryNote: { state: 'used', title: 'T', text: 'Keep refunds out.' } }, { channelId: 'own' })], state())
    expect(screen.getByTestId('memory-note').textContent).toContain('You chose Use it here')
    expect(screen.queryByRole('button', { name: 'Use it here' })).toBeNull()
  })

  it('a press that failed is a line in the thread with Try again (handler 9), and the note stays offered', async () => {
    h.answer.mockRejectedValueOnce(Object.assign(new Error('That note was not found. Nothing was shared.'), { statusCode: 404 }))
    const push = vi.fn()
    const items = threadItems([notice({ text: 'x', memoryNote: { state: 'offered', title: 'T', text: 'Keep.' } }, { channelId: 'own' })], { liveTurnId: null }).items
    render(<ThreadNudgesContext.Provider value={{ push, clear: vi.fn() }}><PartsContext.Provider value={state()}>
      <ThreadInParts items={items} render={(i) => i.kind === 'message' ? partNoticeOf(i.message, null) : null} />
    </PartsContext.Provider></ThreadNudgesContext.Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.objectContaining({ text: 'The note was not put away: That note was not found. Nothing was shared.', retry: expect.any(Function) })))
    expect(screen.getByRole('button', { name: 'Use it here' })).toBeTruthy()
  })
})

describe('the message box\'s To:', () => {
  it('offers each part with who reads it, and says exactly who can read what is typed', () => {
    const parts = state({ to: payments })
    render(<PartsContext.Provider value={parts}><ToChoice fixed={null} /><ReadersLine fixed={null} /></PartsContext.Provider>)
    expect(screen.getByTestId('to-choice').textContent).toContain('To: Payments only')
    expect(screen.getByTestId('readers-line').textContent).toBe('You and Kernel can read it · not Mia')
    fireEvent.click(screen.getByTestId('to-choice'))
    const menu = screen.getByRole('menu', { name: 'Who this goes to' })
    expect(within(menu).getAllByRole('menuitemradio').map(b => b.textContent)).toEqual([
      'EveryoneYou, Mia, Kernel and Scout can read it', 'Payments onlyYou and Kernel can read it · not Mia', 'Only youOnly you can read it',
    ])
    fireEvent.click(within(menu).getByText('Everyone'))
    expect(parts.setTo).toHaveBeenCalledWith({ kind: 'main' })
  })

  it('is not drawn for someone who reads only the main conversation; the line still says who reads it', () => {
    render(<PartsContext.Provider value={state({ parts: [{ kind: 'main' }], choose: false })}><ToChoice fixed={null} /><ReadersLine fixed={null} /></PartsContext.Provider>)
    expect(screen.queryByTestId('to-choice')).toBeNull()
    expect(screen.getByTestId('readers-line').textContent).toBe('You, Mia, Kernel and Scout can read it')
  })

  it('says, under the box, that Send waits while who reads it is being checked', () => {
    render(<PartsContext.Provider value={state({ sendHeld: 'reading' })}><ReadersLine fixed={null} /></PartsContext.Provider>)
    expect(screen.getByTestId('readers-line').textContent).toBe('Checking who can read it…')
  })

  it.each(READ_FAILURES)('says, for %s, why who reads it could not be checked, and that Send waits', (_, error, words) => {
    render(<PartsContext.Provider value={state({ sendHeld: 'failed', sendHeldError: error })}><ReadersLine fixed={null} /></PartsContext.Provider>)
    expect(screen.getByTestId('readers-line').textContent).toBe(`Who can read it could not be checked: ${words} Send waits until it can.`)
  })

  it('is not drawn, nor the line, in a conversation of one person', () => {
    render(<PartsContext.Provider value={state({ parts: [{ kind: 'main' }], choose: false, shared: false })}><ToChoice fixed={null} /><ReadersLine fixed={null} /></PartsContext.Provider>)
    expect(screen.queryByTestId('to-choice')).toBeNull()
    expect(screen.queryByTestId('readers-line')).toBeNull()
  })

  it('shows the part comments in the tray put the message in, and is a refused control while they do', () => {
    render(<PartsContext.Provider value={state()}><ToChoice fixed={payments} /></PartsContext.Provider>)
    const button = screen.getByTestId('to-choice')
    expect(button.textContent).toContain('To: Payments only')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('Share', () => {
  it('Share… is offered only on a message in a block', () => {
    render(<PartsContext.Provider value={state()}><ShareAction messageId="m1" /></PartsContext.Provider>)
    expect(screen.queryByRole('button', { name: 'Share…' })).toBeNull()
    cleanup()
    render(<PartsContext.Provider value={state()}><InPartContext.Provider value={payments}><ShareAction messageId="m1" /></InPartContext.Provider></PartsContext.Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Share…' }))
    expect(screen.getByRole('dialog').textContent).toContain('Share from Payments to Storefront')
  })

  it('names the source part and says the copy goes to everyone, never "from Storefront to Storefront", for a block of the home\'s own place', () => {
    h.preview.data = { text: 'Launch on Thursday.', from: { kind: 'project', name: 'Storefront' }, cannotAccess: [{ personId: 'leo', name: 'Leo Park' }], filesLeftOut: 0, previewKey: 'k2' }
    render(<ShareDialog conversationId="c1" messageId="m1" source={{ who: 'Kernel', at: '10:27' }} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).not.toContain('Storefront to Storefront')
    expect(within(dialog).getByRole('heading').textContent).toBe('Share from Storefront only to everyone')
    expect(dialog.textContent).toContain('A copy goes into the main conversation, for everyone in it, marked “from Storefront”.')
    expect(dialog.textContent).not.toContain('A copy goes into Storefront')
  })

  it('previews the words, who cannot see them now, and shares them, edited first or not', async () => {
    const onClose = vi.fn()
    render(<ShareDialog conversationId="c1" messageId="m1" source={{ who: 'Kernel', at: '10:27' }} onClose={onClose} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('Kernel in Payments · 10:27')
    expect(dialog.textContent).toContain("Everyone in this conversation will see it, including Mia, who can't access Payments, and anyone who joins later. Shared under your name.")
    fireEvent.click(within(dialog).getByRole('button', { name: 'Edit first' }))
    fireEvent.change(within(dialog).getByLabelText('What to share'), { target: { value: 'Failed payments cluster.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(h.share).toHaveBeenCalledWith({ conversationId: 'c1', messageId: 'm1', previewKey: 'k1', clientMessageId: expect.any(String), text: 'Failed payments cluster.' })
  })

  it('a share that failed keeps the dialog with the reason, posts nothing, and reads the preview again when who can see it changed', async () => {
    h.share.mockRejectedValueOnce(Object.assign(new Error('Who can see this has changed. Look at the preview again.'), { statusCode: 409 }))
    const onClose = vi.fn()
    render(<ShareDialog conversationId="c1" messageId="m1" source={{ who: 'Kernel', at: '10:27' }} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(screen.getByTestId('share-problem').textContent).toBe('Nothing was shared: Who can see this has changed. Look at the preview again.'))
    expect(onClose).not.toHaveBeenCalled()
    expect(h.preview.refetch).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(h.share).toHaveBeenCalledTimes(2))
    const [a, b] = h.share.mock.calls.map(c => (c[0] as { clientMessageId: string }).clientMessageId)
    expect(a).toBe(b)
  })

  it('a preview hq will not give says so in its own words, with nothing to share', () => {
    h.preview.data = undefined
    h.preview.error = Object.assign(new Error('That message cannot be shared.'), { statusCode: 404 })
    render(<ShareDialog conversationId="c1" messageId="m1" source={{ who: 'Kernel', at: '10:27' }} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog').textContent).toContain('That message cannot be shared.')
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
  })

  it('a shared message names its sharer and where it came from', () => {
    const shared = msg({ authorId: 'mia', body: { text: 'Failed payments cluster on mobile Safari.', sharedFrom: { kind: 'project', name: 'Payments' } } })
    render(<PartsContext.Provider value={state()}><SharedMessage message={shared as Extract<ConversationMessageView, { kind: 'TEXT' }>} from={{ kind: 'project', name: 'Payments' }} /></PartsContext.Provider>)
    expect(screen.getByTestId('shared-message').textContent).toContain('Miashared from Payments')
  })
})
