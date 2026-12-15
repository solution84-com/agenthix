// @vitest-environment jsdom
/** A task's comments by topic (tasks.md T12 to T17): their order, what folds, one reply box each, @, and what each person may do. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({
  comments: [] as unknown[] | undefined, people: [] as unknown[], error: null as unknown, refetch: vi.fn(), live: {} as Record<string, (c: unknown) => void>, made: null as unknown,
  add: vi.fn(), edit: vi.fn(), remove: vi.fn(), resolve: vi.fn(), reopen: vi.fn(), copy: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string) => (op === 'getTaskComments' ? { data: h.comments, error: h.error, dataUpdatedAt: 0, refetch: h.refetch } : { data: h.people }),
  useAction: (a: unknown) => a, getTaskComments: 'getTaskComments', getTaskMentionPeople: 'getTaskMentionPeople',
  addTaskComment: h.add, editTaskComment: h.edit, removeTaskComment: h.remove, resolveTaskTopic: h.resolve, reopenTaskTopic: h.reopen,
}))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }), useSocketListener: (event: string, f: (c: unknown) => void) => { h.live[event] = f } }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u-sam' } }) }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))
vi.mock('../../../shared/components/sidebar/useSignedInPerson', () => ({ useSignedInPerson: () => ({ username: 'Sam Okafor', isAdmin: false }) }))
vi.mock('../../pages/NewTaskInMenu', () => ({ useNewTaskPlaces: () => [] }))
vi.mock('../../planning/components/task/CreateSubtask', () => ({ CreateSubtask: (p: unknown) => { h.made = p; return <div>the form</div> } }))
vi.mock('@agenthix/ui/primitives', async importOriginal => ({ ...(await importOriginal<object>()), copyText: (t: string) => { h.copy(t); return Promise.resolve(true) } }))

import { taskRights } from '../../../shared/hooks/useTaskRights'
import { offerComment } from '../../commentDraft'
import { TaskCommentsTab } from '../TaskCommentsTab'

const MIA = { userId: 'u-mia', name: 'Mia' }
const role = (myRole: 'VIEWER' | 'PLANNER' | 'MEMBER' | 'ADMIN') => taskRights({ isMember: true, myRole })
let taskId = 0
const task = () => ({ id: `t${taskId}`, key: 'WEB-2', title: 'Open the shop', type: null, project: { id: 'p1', key: 'WEB', name: 'Website' } })
const c = (id: string, minute: number, content: string, over: Record<string, unknown> = {}) => ({
  id, taskId: `t${taskId}`, content, parentId: null, createdAt: new Date(2026, 10, 6, 9, minute), authorType: 'USER', userId: 'u-mia', userName: 'Mia', agent: null, open: true,
  editedAt: null, resolvedAt: null, mentions: [], ...over,
})
const re = (id: string, minute: number, content: string, parentId: string, over: Record<string, unknown> = {}) => c(id, minute, content, { parentId, ...over })
const mine = { userId: 'u-sam', userName: 'You' }
const draw = (over: Partial<Parameters<typeof TaskCommentsTab>[0]> = {}) => render(<TaskCommentsTab task={task()} rights={role('MEMBER')} {...over} />)
const topics = () => screen.getAllByTestId('comment-thread')
const openReply = (t: HTMLElement) => { fireEvent.click(within(t).getByRole('button', { name: 'Reply, or @ someone' })); return within(t).getByRole('textbox', { name: 'Reply, or @ someone' }) as HTMLTextAreaElement }
const type = (box: HTMLTextAreaElement, value: string) => { fireEvent.change(box, { target: { value } }); box.setSelectionRange(value.length, value.length); fireEvent.select(box) }

beforeEach(() => {
  taskId++
  h.comments = []; h.people = [MIA, { userId: 'u-max', name: 'Max' }]; h.error = null; h.made = null
  for (const f of [h.add, h.edit, h.remove, h.resolve, h.reopen]) f.mockReset().mockResolvedValue({ ok: true })
  h.refetch.mockReset(); h.copy.mockReset()
})
afterEach(cleanup)

describe('the topics @SC-1935', () => {
  it('are open ones first, the newest on top, then those resolved, each a line with who and how many replies', () => {
    h.comments = [c('a', 1, 'Which supplier?\n\nTwo will do.', { resolvedAt: new Date() }), re('a1', 2, 'The second.', 'a'), c('b', 3, 'Keep it short.'), c('d', 4, 'When?'), c('m', 5, '__MANIFEST_APPROVAL__:{"runId":"r"}')]
    draw()
    expect(topics().map(t => t.textContent)).toEqual([expect.stringContaining('When?'), expect.stringContaining('Keep it short.'), expect.stringContaining('Which supplier?· Mia · 1 reply · Resolved')])
    expect(screen.queryByText('The second.')).toBeNull()
    fireEvent.click(within(topics()[2]).getByRole('button', { expanded: false, name: /Which supplier/ }))
    expect(screen.getByText('The second.')).toBeTruthy()
  })

  it('show the last two of more than three replies, and the rest when asked', () => {
    h.comments = [c('a', 1, 'When?'), ...[2, 3, 4].map(n => re(`a${n}`, n, `Reply ${n}`, 'a'))]
    draw()
    expect(screen.queryByRole('button', { name: /earlier replies/ })).toBeNull()
    cleanup()
    h.comments.push(re('a5', 5, 'Reply 5', 'a'))
    draw()
    expect(screen.queryByText('Reply 3')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 earlier replies' }))
    expect(screen.getByText('Reply 3')).toBeTruthy()
  })

  it('open whole, unfolded, at the comment a link names, a reply too', () => {
    h.comments = [c('a', 1, 'When?', { resolvedAt: new Date() }), ...[2, 3, 4, 5].map(n => re(`a${n}`, n, `Reply ${n}`, 'a'))]
    draw({ focusCommentId: 'a2' })
    expect(screen.getByText('Reply 2')).toBeTruthy()
  })

  it('say whose request an agent answered, and that a comment was edited', () => {
    h.comments = [c('a', 1, 'Nine of them.', { authorType: 'AGENT', agent: { id: 'g', name: 'Writer', handle: 'writer' }, editedAt: new Date() })]
    draw()
    expect(screen.getByText('Writer, for Mia')).toBeTruthy()
    expect(screen.getByText('edited')).toBeTruthy()
  })

  it('are read again when one is written or changed, and only this task’s', () => {
    draw()
    h.live.taskCommentChanged({ taskId: 'another' })
    expect(h.refetch).not.toHaveBeenCalled()
    h.live.taskCommentChanged({ taskId: `t${taskId}` })
    h.live.taskCommentAdded({ taskId: `t${taskId}` })
    expect(h.refetch).toHaveBeenCalledTimes(2)
  })

  it('say they could not be read, with Try again, never "No comments yet"', () => {
    h.comments = undefined
    h.error = new Error('network')
    draw()
    expect(screen.getByText('The comments could not be read')).toBeTruthy()
    expect(screen.queryByText(/No comments yet/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.refetch).toHaveBeenCalled()
  })
})

describe('writing', () => {
  it('starts a topic at the end, and replies in the topic’s one box', async () => {
    h.comments = [c('a', 1, 'When?'), re('a1', 2, 'Friday.', 'a')]
    draw()
    expect(screen.getAllByRole('button', { name: 'Reply, or @ someone' })).toHaveLength(1)
    type(openReply(topics()[0]), 'Good.')
    fireEvent.click(within(topics()[0]).getByRole('button', { name: 'Reply' }))
    await waitFor(() => expect(h.add).toHaveBeenCalledWith({ taskId: `t${taskId}`, content: 'Good.', mentions: [], parentId: 'a' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start a new topic' }))
    type(screen.getByRole('textbox', { name: 'Start a new topic' }) as HTMLTextAreaElement, 'And who?')
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }))
    await waitFor(() => expect(h.add).toHaveBeenLastCalledWith({ taskId: `t${taskId}`, content: 'And who?', mentions: [] }))
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('names someone with @, by the keyboard, and sends who it is', async () => {
    h.comments = [c('a', 1, 'When?')]
    draw()
    const box = openReply(topics()[0])
    type(box, '@m')
    expect(within(screen.getByRole('listbox', { name: 'People' })).getAllByRole('option').map(o => o.textContent)).toEqual(['MMia', 'MMax'])
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(box.value).toBe('@Max ')
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.click(within(topics()[0]).getByRole('button', { name: 'Reply' }))
    await waitFor(() => expect(h.add).toHaveBeenCalledWith(expect.objectContaining({ content: '@Max', mentions: ['u-max'] })))
  })

  it('keeps what was typed when it is refused, and says why', async () => {
    h.add.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 404, data: { message: 'Comment not found.' } }))
    h.comments = [c('a', 1, 'When?')]
    draw()
    const box = openReply(topics()[0])
    type(box, 'Friday.')
    fireEvent.keyDown(box, { key: 'Enter', metaKey: true })
    expect((await screen.findByRole('alert')).textContent).toContain('Comment not found.')
    expect((within(topics()[0]).getByRole('textbox', { hidden: true }) as HTMLTextAreaElement).value).toBe('Friday.')
  })

  it('has what was put in its box to share, posted by nobody until the person does (T18)', () => {
    offerComment(`t${taskId}`, 'Forty products have enough stock.')
    draw({ offered: 1 })
    expect((screen.getByRole('textbox', { name: 'Start a new topic' }) as HTMLTextAreaElement).value).toBe('Forty products have enough stock.')
    expect(h.add).not.toHaveBeenCalled()
  })

  it('is open to a Viewer, and greyed with why in a closed project', () => {
    h.comments = [c('a', 1, 'When?')]
    draw({ rights: role('VIEWER'), seesWork: false })
    expect((screen.getByRole('button', { name: 'Start a new topic' }) as HTMLButtonElement).disabled).toBe(false)
    cleanup()
    const closed = taskRights({ isMember: true, myRole: 'ADMIN', closedAt: new Date() })
    draw({ rights: closed })
    for (const name of ['Start a new topic', 'Reply, or @ someone']) {
      const box = screen.getByRole('button', { name }) as HTMLButtonElement
      expect([box.disabled, box.title]).toEqual([true, closed.whyNotComment])
    }
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull()
  })
})

describe('what is done with one', () => {
  const menu = (t: HTMLElement, name = 'This topic: more') => { fireEvent.click(within(t).getByRole('button', { name })); return screen.getAllByRole('menuitem').map(i => i.textContent) }

  it('a topic is resolved and reopened by anyone who may comment', async () => {
    h.comments = [c('a', 2, 'When?'), c('b', 1, 'Who?', { resolvedAt: new Date() })]
    draw({ rights: role('VIEWER'), seesWork: false })
    fireEvent.click(within(topics()[0]).getByRole('button', { name: 'Resolve' }))
    expect(h.resolve).toHaveBeenCalledWith({ commentId: 'a' })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Resolve' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(within(topics()[1]).getByRole('button', { expanded: false, name: /Who/ }))
    fireEvent.click(within(topics()[1]).getByRole('button', { name: 'Reopen' }))
    expect(h.reopen).toHaveBeenCalledWith({ commentId: 'b' })
  })

  it('a topic’s ⋯ has what the reader may do: a Viewer, a Planner, its writer, an admin', () => {
    h.comments = [c('a', 1, 'When?')]
    draw({ rights: role('VIEWER'), seesWork: false })
    expect(menu(topics()[0])).toEqual(['Copy link'])
    cleanup()
    draw({ rights: role('PLANNER'), seesWork: false })
    expect(menu(topics()[0])).toEqual(['Copy link', 'Make it a subtask'])
    cleanup()
    draw({ rights: role('ADMIN') })
    expect(menu(topics()[0])).toEqual(['Copy link', 'Make it a subtask', 'Remove'])
    cleanup()
    h.comments = [c('a', 1, 'When?', mine)]
    draw()
    expect(menu(topics()[0])).toEqual(['Copy link', 'Make it a subtask', 'Edit', 'Remove'])
  })

  it('a line hq wrote in their name isn’t theirs to change', () => {
    h.comments = [c('a', 1, 'This task is now done on behalf of Mia.', { ...mine, open: false })]
    draw()
    expect(menu(topics()[0])).toEqual(['Copy link', 'Make it a subtask'])
  })

  it('one is changed in place by its writer, and whom it named stays named', async () => {
    h.people = []
    h.comments = [c('a', 1, 'Ask @Mia.', { ...mine, mentions: [MIA] })]
    draw()
    menu(topics()[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    type(screen.getByRole('textbox', { name: 'Edit comment' }) as HTMLTextAreaElement, 'Ask @Mia today.')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.edit).toHaveBeenCalledWith({ commentId: 'a', content: 'Ask @Mia today.', mentions: ['u-mia'] }))
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('a reply is removed after a question; a first comment with replies can’t be', () => {
    h.comments = [c('a', 1, 'When?', mine), re('a1', 2, 'Friday.', 'a', mine)]
    draw()
    menu(topics()[0])
    expect((screen.getByRole('menuitem', { name: 'Remove' }) as HTMLButtonElement).title).toBe('It has replies')
    fireEvent.keyDown(document, { key: 'Escape' })
    menu(topics()[0], 'This reply: more')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }))
    expect(h.remove).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove this reply?' })).getByRole('button', { name: 'Remove' }))
    expect(h.remove).toHaveBeenCalledWith({ commentId: 'a1' })
  })

  it('makes it a subtask from what was said, and copies a link that opens it', () => {
    h.comments = [c('a', 1, '**Call the van**\n\nBefore Friday.')]
    draw()
    menu(topics()[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make it a subtask' }))
    expect(h.made).toMatchObject({ parent: { key: 'WEB-2' }, start: { title: 'Call the van', description: '**Call the van**\n\nBefore Friday.', type: { kind: 'TASK' } } })
    menu(topics()[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy link' }))
    expect(h.copy).toHaveBeenCalledWith(expect.stringContaining('/tasks/WEB-2?tab=comments&comment=a'))
  })
})
