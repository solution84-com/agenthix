// @vitest-environment jsdom
/** The order of a task's topics (tasks.md T12): by latest activity, set when the page opens, the new-topic box on top. */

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


const names = () => topics().map(t => /When\?|Who\?|Why\?|Which\?|Old\.|Older\./.exec(t.textContent ?? '')?.[0])

describe('the order of the topics @SC-2450', () => {
  it('open ones go by their latest activity, a reply counting and an edit not', () => {
    h.comments = [
      c('a', 1, 'When?'), re('a1', 30, 'Friday.', 'a'),
      c('b', 20, 'Who?'),
      c('d', 10, 'Why?', { editedAt: new Date(2026, 10, 6, 11, 0) }),
    ]
    draw()
    expect(names()).toEqual(['When?', 'Who?', 'Why?'])
  })

  it('resolved ones come after, the last resolved first, whenever they were started', () => {
    h.comments = [
      c('r1', 50, 'Old.', { resolvedAt: new Date(2026, 10, 6, 10, 0) }),
      c('r2', 2, 'Older.', { resolvedAt: new Date(2026, 10, 6, 12, 0) }),
      c('a', 1, 'When?'),
    ]
    draw()
    expect(names()).toEqual(['When?', 'Older.', 'Old.'])
  })

  it('is set when the page opens: a reply shows in its topic, a new topic on top, and nothing else moves', () => {
    h.comments = [c('a', 5, 'When?'), c('b', 4, 'Who?'), c('d', 3, 'Why?')]
    const drawn = draw()
    const read = (next: unknown[]) => { h.comments = next; drawn.rerender(<TaskCommentsTab task={task()} rights={role('MEMBER')} />) }
    read([c('a', 5, 'When?'), c('b', 4, 'Who?'), c('d', 3, 'Why?'), re('d1', 40, 'Soon.', 'd')])
    expect(names()).toEqual(['When?', 'Who?', 'Why?'])
    expect(within(topics()[2]).getByText('Soon.')).toBeTruthy()
    read([c('a', 5, 'When?'), c('b', 4, 'Who?', { resolvedAt: new Date() }), c('d', 3, 'Why?'), re('d1', 40, 'Soon.', 'd'), c('n', 50, 'Which?')])
    expect(names()).toEqual(['Which?', 'When?', 'Who?', 'Why?'])
    expect(within(topics()[2]).getByRole('button', { expanded: false })).toBeTruthy()
  })

  it('stays as it was when the comments are opened again from another tab', () => {
    h.comments = [c('a', 5, 'When?'), c('b', 4, 'Who?')]
    const order = { current: null as string[] | null }
    draw({ order })
    expect(names()).toEqual(['When?', 'Who?'])
    cleanup()
    h.comments = [c('a', 5, 'When?'), c('b', 4, 'Who?'), re('b1', 40, 'Soon.', 'b')]
    draw({ order })
    expect(names()).toEqual(['When?', 'Who?'])
  })

  it('has the new-topic box on top, above every topic', () => {
    h.comments = [c('a', 1, 'When?')]
    draw()
    const box = screen.getByRole('button', { name: 'Start a new topic' })
    expect(box.compareDocumentPosition(topics()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('opens the topic a link names, with the new-topic box still on top', () => {
    h.comments = [c('a', 9, 'When?'), c('b', 1, 'Who?', { resolvedAt: new Date() }), re('b1', 2, 'Soon.', 'b')]
    draw({ focusCommentId: 'b1' })
    expect(screen.getByText('Soon.')).toBeTruthy()
    const box = screen.getByRole('button', { name: 'Start a new topic' })
    expect(box.compareDocumentPosition(topics()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
