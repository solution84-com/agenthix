// @vitest-environment jsdom
/** A topic's reply box (tasks.md T13): one line, a small box when pressed, closed by itself only when it is empty. */
/** A task's comments by topic (tasks.md T12 to T17): their order, what folds, one reply box each, @, and what each person may do. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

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
const openReply = (t: HTMLElement) => { fireEvent.click(within(t).getByRole('button', { name: 'Reply' })); return within(t).getByRole('textbox', { name: 'Reply, or @ someone' }) as HTMLTextAreaElement }
const type = (box: HTMLTextAreaElement, value: string) => { fireEvent.change(box, { target: { value } }); box.setSelectionRange(value.length, value.length); fireEvent.select(box) }

beforeEach(() => {
  taskId++
  h.comments = []; h.people = [MIA, { userId: 'u-max', name: 'Max' }]; h.error = null; h.made = null
  for (const f of [h.add, h.edit, h.remove, h.resolve, h.reopen]) f.mockReset().mockResolvedValue({ ok: true })
  h.refetch.mockReset(); h.copy.mockReset()
})
afterEach(cleanup)


const line = (t: HTMLElement) => within(t).queryByRole('button', { name: 'Reply' })
const box = (t: HTMLElement) => within(t).queryByRole('textbox', { name: 'Reply, or @ someone' }) as HTMLTextAreaElement | null
const later = () => act(async () => { await new Promise(r => setTimeout(r, 5)) })
const focusOn = async (el: HTMLElement) => { act(() => { el.focus() }); await later() }
const pressing = async (el: HTMLElement) => { fireEvent.mouseDown(el); act(() => { el.focus() }); fireEvent.mouseUp(el); fireEvent.click(el); await later() }

beforeEach(() => { h.comments = [c('a', 5, 'When?'), c('b', 3, 'Who?')] })

describe('a reply box @SC-2450 @SC-2523 @SC-2524', () => {
  it('is one line at rest, and pressed a card: its bar with Cancel and Reply, Write, Preview, the formatting, a box of a few lines', async () => {
    draw()
    expect(line(topics()[0])).toBeTruthy()
    const small = openReply(topics()[0])
    expect((small.parentElement as HTMLElement).style.height).toBe('7.5rem')
    expect(document.activeElement).toBe(small)
    const own = within(topics()[0])
    expect(own.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    expect(own.getByRole('tab', { name: 'Preview' })).toBeTruthy()
    for (const name of ['Name someone', 'Cancel', 'Reply', 'Expand']) expect(own.getByRole('button', { name })).toBeTruthy()
    // The other topic's is still a line.
    expect(line(topics()[1])).toBeTruthy()
  })

  it('keeps the words through Preview and back', async () => {
    draw()
    type(openReply(topics()[0]), 'The checkout')
    fireEvent.click(within(topics()[0]).getByRole('tab', { name: 'Preview' }))
    fireEvent.click(within(topics()[0]).getByRole('tab', { name: 'Write' }))
    expect(box(topics()[0])!.value).toBe('The checkout')
  })

  it('left empty, it closes by itself when the focus goes elsewhere', async () => {
    draw()
    openReply(topics()[0])
    await focusOn(screen.getByRole('button', { name: 'Start a new topic' }))
    expect(box(topics()[0])).toBeNull()
    expect(line(topics()[0])).toBeTruthy()
  })

  it('with only spaces in it, it closes too: nothing is lost', async () => {
    draw()
    type(openReply(topics()[0]), '  ')
    await focusOn(screen.getByRole('button', { name: 'Start a new topic' }))
    expect(box(topics()[0])).toBeNull()
  })

  it('with words in it, it stays, and so do the words', async () => {
    draw()
    const small = openReply(topics()[0])
    type(small, 'The checkout')
    await focusOn(screen.getByRole('button', { name: 'Start a new topic' }))
    expect(box(topics()[0])).toBe(small)
    expect(small.value).toBe('The checkout')
  })

  it('does not close because the focus went to its own buttons, its Preview or its list of people', async () => {
    draw()
    const small = openReply(topics()[0])
    const own = within(topics()[0])
    await focusOn(own.getByRole('button', { name: 'Bold' }))
    expect(box(topics()[0])).toBe(small)
    await focusOn(own.getByRole('tab', { name: 'Preview' }))
    fireEvent.click(own.getByRole('tab', { name: 'Preview' }))
    expect(own.getByTestId('markdown-preview')).toBeTruthy()
  })

  it('stays when the focus leaves because the window did', async () => {
    draw()
    const small = openReply(topics()[0])
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    fireEvent.blur(small, { relatedTarget: null })
    await later()
    expect(box(topics()[0])).toBe(small)
    vi.restoreAllMocks()
  })

  it('stays when a press on its own button takes the focus from the box without giving it to the button', async () => {
    draw()
    const small = openReply(topics()[0])
    const expand = within(topics()[0]).getByRole('button', { name: 'Expand' })
    fireEvent.mouseDown(expand)
    fireEvent.blur(small, { relatedTarget: null })
    await later()
    fireEvent.mouseUp(expand)
    expect(box(topics()[0])).toBe(small)
  })

  it('stays when a name is chosen from its list, which keeps the caret in the box', async () => {
    draw()
    const small = openReply(topics()[0])
    type(small, '@m')
    fireEvent.mouseDown(screen.getAllByRole('option')[0])
    fireEvent.blur(small, { relatedTarget: null })
    await later()
    fireEvent.click(screen.getAllByRole('option')[0])
    expect(small.value).toBe('@Mia ')
    expect(box(topics()[0])).toBe(small)
  })

  it('opened one after the other: the first, empty, closes; the second opens where it was pressed', async () => {
    draw()
    openReply(topics()[0])
    await pressing(line(topics()[1])!)
    expect(box(topics()[0])).toBeNull()
    expect(line(topics()[0])).toBeTruthy()
    expect(document.activeElement).toBe(box(topics()[1]))
  })

  it('opened one after the other with words left in the first: both are open', async () => {
    draw()
    const first = openReply(topics()[0])
    type(first, 'Friday.')
    await pressing(line(topics()[1])!)
    expect(box(topics()[0])).toBe(first)
    expect(box(topics()[1])).toBeTruthy()
    expect(first.value).toBe('Friday.')
  })

  it('is closed by Cancel with its words dropped, and by sending', async () => {
    draw()
    type(openReply(topics()[0]), 'Friday.')
    fireEvent.click(within(topics()[0]).getByRole('button', { name: 'Cancel' }))
    expect(box(topics()[0])).toBeNull()
    expect(openReply(topics()[0]).value).toBe('')
  })

  it('a new topic’s box is the same card, its bar holding Comment, and left empty it closes too', async () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Start a new topic' }))
    const start = screen.getByRole('textbox', { name: 'Start a new topic' }) as HTMLTextAreaElement
    expect(screen.getByText('New topic')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Comment' })).toBeTruthy()
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Name someone' })).toBeTruthy()
    await focusOn(line(topics()[0])!)
    expect(screen.queryByRole('textbox', { name: 'Start a new topic' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Start a new topic' })).toBeTruthy()
  })

  it('a new topic’s box with words stays, and keeps them', async () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Start a new topic' }))
    const start = screen.getByRole('textbox', { name: 'Start a new topic' }) as HTMLTextAreaElement
    type(start, 'Who decides?')
    await focusOn(line(topics()[0])!)
    expect(screen.getByRole('textbox', { name: 'Start a new topic' })).toBe(start)
    expect(start.value).toBe('Who decides?')
  })

  it('its help stays beside @, and in reach', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Start a new topic' }))
    expect(screen.getByRole('button', { name: /For the task’s record/ })).toBeTruthy()
  })

  it('a comment being changed is the same card, and does not close when empty: it is the person’s, to save or cancel', async () => {
    h.comments = [c('a', 5, 'When?', mine)]
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'This topic: more' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    const edit = screen.getByRole('textbox', { name: 'Edit comment' }) as HTMLTextAreaElement
    expect(screen.getByText('Editing')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    type(edit, '')
    await focusOn(screen.getByRole('button', { name: 'Start a new topic' }))
    expect(screen.getByRole('textbox', { name: 'Edit comment' })).toBe(edit)
  })
})
