// @vitest-environment jsdom
/**
 * Comments mode of the full-screen view's right panel (comments spec section 6 and *Screens*; the references 03 to 05):
 * the list with Open and Resolved, ＋ Add with its form, a thread with its reply box, Mention and Resolve,
 * Mention putting the comment in the pinned chat's box while Comments stays open, each failure said where the product's rules say, and nothing of
 * it on what takes no comments.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { CommentView, CommentTarget } from '@agenthix/core'

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  asked: [] as string[],
  add: vi.fn(), resolve: vi.fn(), reply: vi.fn(), send: vi.fn(), remove: vi.fn(), edit: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getFileComments: 'getFileComments', getProjectMembers: 'getProjectMembers',
  getConversation: 'getConversation', getOrgAgents: 'getOrgAgents', getCommentSendWhere: 'getCommentSendWhere',
  addFileComment: h.add, resolveFileComment: h.resolve, replyToFileComment: h.reply, sendConversationMessage: h.send,
  deleteFileComment: h.remove, editFileComment: h.edit,
  useQuery: (op: string, _args: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, refetch: vi.fn(), dataUpdatedAt: 0 }
    h.asked.push(op)
    return { data: h.data[op], error: h.errors[op] ?? null, refetch: vi.fn(async () => {}), dataUpdatedAt: Date.now() }
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'sam' } }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }) }))
vi.mock('../../shared/hooks/useAgentImageUrl', () => ({ useAgentImageUrl: () => null }))

import { useCommentsView } from '../hooks/useCommentsView'
import { CommentTrayContext, useCommentTray } from '../commentTray'
import { TrayComments } from '../components/TrayComments'
import { fileStateWords } from '../commentWords'

const FILE: CommentTarget = { loc: { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }, path: 'plans/pricing.md' }
const LP = { id: 'conv-lp', title: 'Launch plan', channelPlace: null }

const view = (id: string, at: string, over: Partial<CommentView> = {}): CommentView => ({
  id, file: FILE, sourcePlace: 'project:p1', by: 'sam', at, part: { kind: 'block', lines: [3, 3], text: '| Starter | One shop | £9 |' },
  fromPage: false, fileFingerprint: null, fileVersion: null, versions: null, says: '£9 feels low', state: 'open', resolved: null,
  missingSince: null, fileState: 'same', editedAt: null, toReview: false, mayChange: false, mayPost: true, replies: [], sends: [], ...over,
})

const starter = view('c1', '2026-11-25T10:48:00Z', {
  sends: [{ conversation: LP, messageId: 'm1', by: 'sam', at: '2026-11-25T10:50:00Z', asReply: false }],
  replies: [{ id: 'r1', by: { kind: 'agent', id: 'kernel' }, at: '2026-11-25T10:53:00Z', says: 'Raised Starter to £12.', writtenIn: LP, movedFrom: null, mayChange: false, editedAt: null }],
  toReview: true,
})
const trial = view('c3', '2026-11-25T10:47:00Z', { by: 'mia', part: { kind: 'block', lines: [9, 9], text: 'Whether Starter keeps the free trial.' }, says: 'Do we keep the free trial?' })
const vat = view('c4', '2026-11-25T10:40:00Z', { state: 'resolved', by: 'ana', says: 'Say that VAT is included', resolved: { by: 'mia', at: '2026-11-25T10:58:00Z' }, mayPost: false })

function comments(over: Partial<{ open: CommentView[]; resolved: CommentView[]; mayPost: boolean; file: unknown }> = {}) {
  const open = over.open ?? [starter, trial]
  return {
    seenBy: { kind: 'place', place: 'project:p1', name: 'Storefront' },
    file: over.file ?? { state: 'ready', fingerprint: `sha256:${'a'.repeat(64)}`, version: '1:1' },
    open, resolved: over.resolved ?? [vat], toReview: open.filter(c => c.toReview).length, mayPost: over.mayPost ?? true,
  }
}

let latest: ReturnType<typeof useCommentsView> | null = null

function TrayProbe() {
  const tray = useCommentTray()
  return tray ? <TrayComments tray={tray} conversationId="conv-lp" /> : null
}

function Harness({ file = FILE, initialComment, drawn, onShowNew }: { file?: CommentTarget | null; initialComment?: string; drawn?: string; onShowNew?: () => void }) {
  const c = useCommentsView({ file, phone: false, initialMode: null, initialComment })
  latest = c
  return (
    <div>
      <p data-testid="mode">{String(c.mode)}</p>
      {c.available && <button type="button" onClick={c.toggleComments}>Comments · {c.count}</button>}
      {c.source}
      {c.panelFor('markdown', drawn, onShowNew)}
      <CommentTrayContext.Provider value={c.tray}><TrayProbe /></CommentTrayContext.Provider>
    </div>
  )
}

async function openPanel(props: Parameters<typeof Harness>[0] = {}) {
  await act(async () => { render(<Harness {...props} />) })
  fireEvent.click(screen.getByRole('button', { name: /^Comments · / }))
  await act(async () => {})
}

beforeEach(() => {
  h.asked = []
  h.errors = {}
  h.data = {
    getFileComments: comments(),
    getProjectMembers: [{ userId: 'mia', person: { name: 'Mia', avatarUrl: null } }, { userId: 'ana', person: { name: 'Ana', avatarUrl: null } }],
    getOrgAgents: { agents: [{ agent: { id: 'kernel', name: 'Kernel', avatarUrl: null } }] },
  }
  for (const f of [h.add, h.resolve, h.reply, h.send, h.remove, h.edit]) f.mockReset().mockResolvedValue({})
})
afterEach(() => { cleanup(); latest = null })

describe('Comments mode: the list @SC-2262', () => {
  it('says who sees them, counts Open with no "to review", and draws each row with its latest reply', async () => {
    await openPanel()
    expect(screen.getByRole('button', { name: 'Comments · 2' })).toBeTruthy()
    expect(screen.getByTestId('comments-seen-by').textContent).toBe('Seen by everyone in Storefront')
    expect(screen.getByRole('tab', { name: 'Open · 2' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Resolved · 1' })).toBeTruthy()
    const rows = screen.getAllByTestId('comment-row')
    // Numbered by when they were made, across both lists: the resolved one was first.
    expect(within(rows[0]).getByText('3')).toBeTruthy()
    expect(within(rows[0]).getByText('Starter · One shop · £9')).toBeTruthy()
    // The tile says nothing of where it was sent, and has no To review: the thread has the detail.
    expect(within(rows[0]).queryByText(/You · /)).toBeNull()
    expect(within(rows[0]).queryByText('sent to Launch plan')).toBeNull()
    expect(within(within(rows[0]).getByTestId('latest-reply')).getByText('Kernel')).toBeTruthy()
    expect(within(rows[0]).queryByText('To review')).toBeNull()
    expect(within(rows[0]).getByText('1 reply')).toBeTruthy()
    expect(within(rows[1]).getByText(/Mia · /)).toBeTruthy()
  })

  it('lists Resolved read only, with who resolved it and that it is cleared in 30 days', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('tab', { name: 'Resolved · 1' }))
    const row = screen.getByTestId('comment-row')
    expect(within(row).getByText(/Resolved by Mia · .* · cleared in 30 days/)).toBeTruthy()
    expect(within(row).queryByRole('button', { name: 'Resolve' })).toBeNull()
  })

  it('says the empty list and how to start', async () => {
    h.data.getFileComments = comments({ open: [], resolved: [] })
    await openPanel()
    expect(screen.getByText('No comments yet')).toBeTruthy()
  })

  it('says a file whose site is not answering in the meta line, keeping the comments listed', async () => {
    h.data.getFileComments = comments({ file: { state: 'unreachable' } })
    await openPanel()
    expect(screen.getByText(/its site is not answering/)).toBeTruthy()
    expect(screen.getAllByTestId('comment-row')).toHaveLength(2)
  })

  it('says a comment whose part could not be found is Unpinned, with its earlier text', async () => {
    await openPanel()
    act(() => latest!.frameFor('markdown')!.onLost(['c3']))
    const row = screen.getAllByTestId('comment-row')[1]
    const flag = fileStateWords(trial, true)!
    const chip = within(row).getByRole('button', { name: `${flag.tag}: why` })
    expect(within(row).queryByTestId('comment-state-words')).toBeNull()
    // Pressed (a phone has no hover), it says why, with the part's earlier text.
    fireEvent.click(chip)
    expect(within(row).getByTestId('comment-state-words').textContent).toBe(`${flag.why} It was: “Whether Starter keeps the free trial.”.`)
    expect(screen.queryByTestId('comment-thread')).toBeNull()
  })

  it('shows the read that failed in place of the list, with Try again', async () => {
    h.data.getFileComments = undefined
    h.errors.getFileComments = Object.assign(new Error('Network'), { statusCode: 503 })
    await openPanel()
    expect(screen.getByText(/The comments/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('Comments mode: a thread', () => {
  it('says a reply fitted again goes into the place\'s channel, when hq says so (rule 5)', async () => {
    h.data.getCommentSendWhere = { kind: 'place', place: 'project:p1', name: 'Storefront', open: true }
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter · One shop · £9: open its thread/ }))
    expect(within(screen.getByTestId('comment-thread')).getByText('goes to Launch plan, in the Storefront channel')).toBeTruthy()
  })

  it('says why a reply cannot go where its comment was sent', async () => {
    h.data.getCommentSendWhere = { kind: 'refused', why: "You can't post where this comment was sent in this conversation." }
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter · One shop · £9: open its thread/ }))
    expect(within(screen.getByTestId('comment-thread')).getByText(/You can't post where this comment was sent/)).toBeTruthy()
  })

  it('opens a row\'s thread, its reply going to the conversation it was sent to, as a message carrying the comment', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter · One shop · £9: open its thread/ }))
    const thread = screen.getByTestId('comment-thread')
    expect(within(thread).getAllByTestId('thread-entry')).toHaveLength(2)
    expect(within(thread).getByText('goes to Launch plan')).toBeTruthy()
    fireEvent.change(within(thread).getByLabelText('Reply'), { target: { value: 'Close, but show the price too' } })
    await act(async () => { fireEvent.click(within(thread).getByRole('button', { name: 'Reply' })) })
    expect(h.send).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'conv-lp', text: 'Close, but show the price too', replyTo: 'c1' }))
    expect(h.reply).not.toHaveBeenCalled()
  })

  it('keeps a reply on the comment when it was never sent; a reply that failed keeps its words with Retry, sent again with the same id', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 2, Whether Starter/ }))
    const thread = screen.getByTestId('comment-thread')
    expect(within(thread).getByText('stays on the comment')).toBeTruthy()
    h.reply.mockRejectedValueOnce(Object.assign(new Error('The comment was resolved. Nothing was changed.'), { statusCode: 409 }))
    fireEvent.change(within(thread).getByLabelText('Reply'), { target: { value: 'Yes, keep it' } })
    await act(async () => { fireEvent.click(within(thread).getByRole('button', { name: 'Reply' })) })
    expect(within(thread).getByText(/Not sent\..*Your words are kept/)).toBeTruthy()
    expect((within(thread).getByLabelText('Reply') as HTMLTextAreaElement).value).toBe('Yes, keep it')
    await act(async () => { fireEvent.click(within(thread).getByRole('button', { name: 'Retry' })) })
    expect(h.reply).toHaveBeenLastCalledWith({ commentId: 'c3', says: 'Yes, keep it' })
  })

  it('sends a reply to a conversation again with the same client message id', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter/ }))
    const thread = screen.getByTestId('comment-thread')
    h.send.mockRejectedValueOnce(new Error('Network'))
    fireEvent.change(within(thread).getByLabelText('Reply'), { target: { value: 'Again' } })
    await act(async () => { fireEvent.click(within(thread).getByRole('button', { name: 'Reply' })) })
    await act(async () => { fireEvent.click(within(thread).getByRole('button', { name: 'Retry' })) })
    expect(h.send).toHaveBeenCalledTimes(2)
    expect(h.send.mock.calls[0][0].clientMessageId).toBe(h.send.mock.calls[1][0].clientMessageId)
  })

  it('shows "replied in a conversation" in place of words the reader may not read, with the move', async () => {
    h.data.getFileComments = comments({
      open: [view('c5', '2026-11-25T10:48:00Z', {
        sends: [{ conversation: null, messageId: null, by: 'ana', at: '2026-11-25T10:49:00Z', asReply: false }], toReview: true,
        replies: [{ id: 'r5', by: { kind: 'agent', id: 'kernel' }, at: '2026-11-25T10:53:00Z', says: null, writtenIn: null, movedFrom: { part: { kind: 'lines', lines: [12, 12], text: 'Standard delivery · 2 to 3 days' }, fingerprint: null }, mayChange: false, editedAt: null }],
      })],
    })
    await openPanel()
    const row = screen.getByTestId('comment-row')
    expect(within(row).getByText(/replied in a conversation · moved/)).toBeTruthy()
    fireEvent.click(within(row).getByRole('button', { name: /open its thread/ }))
    expect(screen.getByText(/moved from line 12 · “Standard delivery · 2 to 3 days”/)).toBeTruthy()
    expect(within(screen.getByTestId('comment-thread')).getByText('sent to a conversation')).toBeTruthy()
  })

  it('does not carry words typed in one thread to another opened from its pin (its card, wide)', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter/ }))
    fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'Half written' } })
    act(() => latest!.frameFor('markdown')!.onPinPress(['c3']))
    // Wide, the pin opens its card on the file (pinCard.test.tsx) and the panel goes back to the list, its row selected.
    expect(screen.queryByTestId('comment-thread')).toBeNull()
    expect(latest!.frameFor('markdown')!.card?.ids).toEqual(['c3'])
    expect(screen.queryByDisplayValue('Half written')).toBeNull()
  })

  it('opens at a comment named by a chip or a link', async () => {
    await act(async () => { render(<Harness initialComment="c1" />) })
    expect(screen.getByTestId('mode').textContent).toBe('comments')
    expect(screen.getByTestId('comment-thread')).toBeTruthy()
  })
})

describe('Comments mode: adding one', () => {
  it('asks for a part, then posts the picked part with the words', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Add a comment' }))
    expect(screen.getByText('Pick the part this is about')).toBeTruthy()
    expect(latest!.frameFor('markdown')!.picking).toBe(true)
    act(() => latest!.frameFor('markdown')!.onPick({ kind: 'block', lines: [5, 5], text: '| Scale | Many shops | £79 |' }))
    expect(screen.getByTestId('picked-quote').textContent).toBe('| Scale | Many shops | £79 |')
    expect(screen.queryByTestId('picked-in-page')).toBeNull()
    fireEvent.change(screen.getByLabelText('What should change'), { target: { value: 'Show the yearly price too.' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(h.add).toHaveBeenCalledWith({ file: FILE, part: { kind: 'block', lines: [5, 5], text: '| Scale | Many shops | £79 |' }, says: 'Show the yearly price too.' })
    expect(screen.queryByTestId('add-comment-form')).toBeNull()
  })

  it('marks a part picked inside a page, with its text as it will be posted, and sends fromPage', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Add a comment' }))
    act(() => latest!.frameFor('markdown')!.onPick({ kind: 'element', element: 'h2', text: 'Order summary' }, 'page'))
    // A plain line, not a warning: every pick on a page is made inside it.
    const mark = screen.getByTestId('picked-in-page')
    expect(mark.textContent).toBe('Picked on the page: ‘Order summary’.')
    expect(mark.querySelector('svg')).toBeNull()
    expect(mark.className).not.toMatch(/warning/)
    expect(screen.getByTestId('picked-quote').textContent).toBe('Order summary')
    fireEvent.change(screen.getByLabelText('What should change'), { target: { value: 'Add the VAT line here.' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(h.add).toHaveBeenCalledWith(expect.objectContaining({ fromPage: true }))
  })

  it('says a comment that did not post on its form, keeping the words, with Retry', async () => {
    h.add.mockRejectedValueOnce(new Error('Network'))
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Add a comment' }))
    act(() => latest!.frameFor('markdown')!.onPick({ kind: 'block', lines: [5, 5], text: 'Scale' }))
    fireEvent.change(screen.getByLabelText('What should change'), { target: { value: 'Yearly too' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(screen.getByText(/Not saved\./)).toBeTruthy()
    expect((screen.getByLabelText('What should change') as HTMLTextAreaElement).value).toBe('Yearly too')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })

  it('says only that it was not saved when hq gave no words of its own', async () => {
    h.add.mockRejectedValueOnce(new Error(''))
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Add a comment' }))
    act(() => latest!.frameFor('markdown')!.onPick({ kind: 'block', lines: [5, 5], text: 'Scale' }))
    fireEvent.change(screen.getByLabelText('What should change'), { target: { value: 'Yearly too' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(screen.getByText(/^Not saved\./).textContent).toMatch(/^Not saved\. (.+ )?Your words are kept; try again\.$/)
    expect(screen.getByText(/^Not saved\./).textContent!.match(/Not saved/g)).toHaveLength(1)
  })

  it('offers no Add to a viewer of the place, and none for a renderer that cannot pick', async () => {
    h.data.getFileComments = comments({ mayPost: false })
    await openPanel()
    expect(screen.queryByRole('button', { name: 'Add a comment' })).toBeNull()
  })
})

describe("Comments mode: authors' names from hq", () => {
  it('draws the names the comments carry, and reads no agents or members for them', async () => {
    const named = (v: CommentView): CommentView => ({ ...v, names: { 'person:mia': { name: 'Mia Hart', avatarUrl: null }, 'agent:kernel': { name: 'Kernel', avatarUrl: null } } })
    h.data.getFileComments = { ...comments({ open: [starter, trial].map(named), resolved: [vat].map(named) }) }
    await openPanel()
    const rows = screen.getAllByTestId('comment-row')
    expect(within(rows[1]).getByText(/Mia Hart · /)).toBeTruthy()
    expect(within(within(rows[0]).getByTestId('latest-reply')).getByText('Kernel')).toBeTruthy()
    expect(h.asked).not.toContain('getOrgAgents')
    expect(h.asked).not.toContain('getProjectMembers')
  })
})

describe('Comments mode: a drawn file older than its comments', () => {
  const NOW = `sha256:${'a'.repeat(64)}`
  const BEFORE = `sha256:${'b'.repeat(64)}`

  it('says the file changed, offers Show the new version, and draws no pin and takes no pick on the old content', async () => {
    const onShowNew = vi.fn()
    await openPanel({ drawn: BEFORE, onShowNew })
    expect(screen.getByText(/This file changed since it was opened/)).toBeTruthy()
    expect(latest!.frameFor('markdown', BEFORE)!.pins).toEqual([])
    expect(screen.queryByRole('button', { name: 'Add a comment' })).toBeNull()
    // The comments are still listed, with their words.
    expect(screen.getAllByTestId('comment-row')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Show the new version' }))
    expect(onShowNew).toHaveBeenCalledTimes(1)
  })

  it('draws the pins when the drawn file is the one the comments are read against', async () => {
    await openPanel({ drawn: NOW, onShowNew: vi.fn() })
    expect(screen.queryByText(/This file changed since it was opened/)).toBeNull()
    expect(latest!.frameFor('markdown', NOW)!.pins.map(p => p.id)).toEqual(['c1', 'c3'])
    expect(screen.getByRole('button', { name: 'Add a comment' })).toBeTruthy()
  })

  it('says nothing when either fingerprint is unknown (an artefact, a site that gives none)', async () => {
    h.data.getFileComments = comments({ file: { state: 'ready', fingerprint: null, version: '1:1' } })
    await openPanel({ drawn: BEFORE })
    expect(screen.queryByText(/This file changed since it was opened/)).toBeNull()
    expect(latest!.frameFor('markdown', BEFORE)!.pins).toHaveLength(2)
    expect(latest!.frameFor('markdown')!.pins).toHaveLength(2)
  })
})

describe('Comments mode: Resolve and Mention', () => {
  it('opens the attention dialog with Try again when Resolve fails', async () => {
    h.resolve.mockRejectedValueOnce(Object.assign(new Error('You can only read this place. Nothing was changed.'), { statusCode: 403 }))
    await openPanel()
    expect(within(screen.getAllByTestId('comment-row')[0]).queryByRole('button', { name: 'Resolve' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter/ }))
    await act(async () => { fireEvent.click(within(screen.getByTestId('comment-thread')).getByRole('button', { name: 'Resolve' })) })
    expect(screen.getByTestId('attention-text').textContent).toMatch(/You can only read this place/)
  })

  it('puts the comment in the box as a removable chip, Comments staying open, and the tile says Mentioned while it is there', async () => {
    await openPanel()
    const row = () => screen.getAllByTestId('comment-row')[0]
    fireEvent.click(within(row()).getByRole('button', { name: 'Mention' }))
    expect(screen.getByTestId('mode').textContent).toBe('comments')
    expect(screen.queryByTestId('comment-thread')).toBeNull()
    expect(within(row()).getByText('Mentioned')).toBeTruthy()
    expect(within(row()).queryByRole('button', { name: 'Mention' })).toBeNull()
    // A second one goes in the same message, with no going back and forth.
    fireEvent.click(within(screen.getAllByTestId('comment-row')[1]).getByRole('button', { name: 'Mention' }))
    const tray = screen.getByTestId('tray-comments')
    expect(within(tray).getByText('3 · Starter · One shop · £9')).toBeTruthy()
    expect(within(tray).getByText(/^2 · Whether Starter/)).toBeTruthy()
    fireEvent.click(within(tray).getByRole('button', { name: 'Remove comment 3' }))
    expect(within(row()).getByRole('button', { name: 'Mention' })).toBeTruthy()
  })

  it('mentions from the thread too, beside Resolve', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 2, Whether Starter/ }))
    const thread = screen.getByTestId('comment-thread')
    fireEvent.click(within(thread).getByRole('button', { name: 'Mention' }))
    expect(within(thread).getByText('Mentioned')).toBeTruthy()
    expect(screen.getByTestId('mode').textContent).toBe('comments')
  })

  it('says under the chips when the message goes into a place\'s channel, and why when it cannot go here', async () => {
    h.data.getCommentSendWhere = { kind: 'place', place: 'project:pay', name: 'Payments', open: false }
    await openPanel()
    fireEvent.click(within(screen.getAllByTestId('comment-row')[0]).getByRole('button', { name: 'Mention' }))
    expect(screen.getByTestId('tray-comments-where').textContent).toBe('Goes with a message in the Payments channel')
    cleanup()
    h.data.getCommentSendWhere = { kind: 'refused', why: 'These comments are on files of different places.' }
    await openPanel()
    fireEvent.click(within(screen.getAllByTestId('comment-row')[0]).getByRole('button', { name: 'Mention' }))
    expect(screen.getByTestId('tray-comments-where').textContent).toBe('These comments are on files of different places.')
  })

  it('says nothing under the chips when the message goes to everyone', async () => {
    h.data.getCommentSendWhere = { kind: 'main' }
    await openPanel()
    fireEvent.click(within(screen.getAllByTestId('comment-row')[0]).getByRole('button', { name: 'Mention' }))
    expect(screen.queryByTestId('tray-comments-where')).toBeNull()
  })

  it('closes the thread with Escape, letting go of its comment, then closes the panel', async () => {
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: /Comment 3, Starter/ }))
    act(() => { expect(latest!.escape()).toBe(true) })
    expect(screen.queryByTestId('comment-thread')).toBeNull()
    expect(screen.getAllByTestId('comment-row').some(r => r.getAttribute('aria-current') === 'true')).toBe(false)
    expect(screen.getByTestId('mode').textContent).toBe('comments')
    act(() => { expect(latest!.escape()).toBe(true) })
    expect(screen.getByTestId('mode').textContent).toBe('null')
    expect(latest!.escape()).toBe(false)
  })
})

describe('what has no comments', () => {
  it('takes no comments on what has none (a commit\'s file, a knowledge page)', async () => {
    await act(async () => { render(<Harness file={null} />) })
    expect(latest!.available).toBe(false)
    expect(h.asked).not.toContain('getFileComments')
  })
})
