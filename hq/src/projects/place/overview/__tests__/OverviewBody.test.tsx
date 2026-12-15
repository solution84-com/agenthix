// @vitest-environment jsdom
/** A project's Overview (roadmap.md RD13 to RD17): what it draws of the server's answer, who may press what, and what a failed press says. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))

const h = vi.hoisted(() => ({
  reads: {} as Record<string, unknown>, refetch: vi.fn(), runTask: vi.fn(), updateTask: vi.fn(), setTaskOnBehalfOf: vi.fn(), approveManifest: vi.fn(), rejectManifest: vi.fn(), asked: [] as unknown[][],
}))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args: unknown) => { h.asked.push([op, args]); return { data: undefined, error: null, isLoading: false, dataUpdatedAt: Date.now(), refetch: h.refetch, ...(h.reads[op] as object) } },
  useAction: (op: 'runTask' | 'updateTask' | 'setTaskOnBehalfOf' | 'approveManifest' | 'rejectManifest') => h[op],
  getProjectOverview: 'getProjectOverview', getTaskSession: 'getTaskSession', getSessionPendingManifest: 'getSessionPendingManifest',
  runTask: 'runTask', updateTask: 'updateTask', setTaskOnBehalfOf: 'setTaskOnBehalfOf', approveManifest: 'approveManifest', rejectManifest: 'rejectManifest',
}))
vi.mock('../../../agents/avatarOf', () => ({ avatarOf: () => null }))
vi.mock('../../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import type { AttentionRow, ProjectOverviewAnswer } from '../../../planning/overviewRead'
import { OverviewBody } from '../OverviewBody'

const agent = { id: 'a1', name: 'Wren', handle: 'wren' }
const task = (n: number, title: string) => ({ id: `t${n}`, key: `WEB-${n}`, title })
const since = new Date(Date.now() - 20 * 60_000)
const ROWS: AttentionRow[] = [
  { kind: 'waiting', task: task(1, 'Book the photographer'), agent, ask: 'approval', forYou: true, since, why: 'Awaiting tool approval' },
  { kind: 'failed', task: task(2, 'Write the report'), agent, since, why: 'The export came back empty' },
  { kind: 'noAgent', task: task(3, 'Post the offers') },
  { kind: 'held', task: task(4, 'Choose the emails'), agent, changedBy: 'Leader', since },
  { kind: 'late', task: task(5, 'Agree the scope'), agent: null, due: '2020-01-08' },
]
const COUNTS = { BACKLOG: 1, TODO: 2, IN_PROGRESS: 3, DONE: 4, total: 10 }
const answer = (patch: Partial<ProjectOverviewAnswer> = {}): ProjectOverviewAnswer => ({
  milestones: {
    ours: [{ milestone: { id: 'm2', key: 'WEB-9', name: 'Launch', date: '2040-05-28', released: false, releasedAt: null, project: { id: 'p1', key: 'WEB', name: 'Web' } }, total: { done: 1, total: 2, atRisk: 0 }, split: { here: { done: 1, total: 2 }, others: null }, unseen: 0 }],
    others: [{ milestone: { name: 'Spring sale', date: null, released: false, address: 'a'.repeat(32) }, total: { done: 9, total: 34, atRisk: 1 }, split: { here: { done: 1, total: 11 }, others: { done: 8, total: 23 } }, unseen: 4 }],
  },
  attention: ROWS, more: 3, counts: COUNTS, running: [{ task: task(6, 'Brief support'), agent, since }], ...patch,
})

let at = ''
function Where() { const l = useLocation(); at = l.pathname + l.search; return null }
const show = (data: ProjectOverviewAnswer | undefined, props: Partial<Parameters<typeof OverviewBody>[0]> = {}) => {
  h.reads.getProjectOverview = { data }
  return render(
    <MemoryRouter initialEntries={['/projects/WEB']}>
      <Where />
      <Routes><Route path="*" element={<OverviewBody project={{ id: 'p1', key: 'WEB' }} home="/projects/WEB" agents={[{ ...agent, role: null, avatarUrl: null }]} mayAct {...props} />} /></Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => { h.reads = {}; h.asked = []; for (const f of [h.refetch, h.runTask, h.updateTask, h.setTaskOnBehalfOf, h.approveManifest]) f.mockReset().mockResolvedValue(undefined) })
afterEach(cleanup)

describe('on track @SC-2441', () => {
  it('puts this project’s own milestones before the others it is part of, each with its one total, both sides of it, and how many are at risk', () => {
    show(answer())
    const group = (name: string) => within(screen.getByRole('region', { name })).getByRole('link')
    const ours = group('This project’s milestones'), hidden = group('Other milestones we’re part of')
    expect(ours.textContent).toMatch(/^LaunchWEB-9 · 28 May 2040 · in .*1 of 2 doneThis project1 of 2Other projectsNone$/)
    expect(ours.getAttribute('href')).toBe('/milestones/WEB-9')
    expect(hidden.textContent).toBe('Spring sale1 at riskAnother project · No date9 of 34 doneThis project1 of 11Other projects8 of 23')
    expect(hidden.getAttribute('href')).toBe(`/milestones/${'a'.repeat(32)}`)
    expect(screen.getAllByRole('heading').map(h => h.textContent).slice(0, 3)).toEqual(['On track?', 'This project’s milestones', 'Other milestones we’re part of'])
  })
  it('leaves out a group with none, and the whole where both have none', () => {
    const { ours } = answer().milestones
    show(answer({ milestones: { ours, others: [] } }))
    expect(screen.queryByText('Other milestones we’re part of')).toBeNull()
    cleanup()
    show(answer({ milestones: { ours: [], others: [] } }))
    expect(screen.queryByText('On track?')).toBeNull()
  })
})

describe('needs attention @SC-2441', () => {
  it('has a button only where there is something to press, and says how many more there are', () => {
    show(answer())
    const rows = within(screen.getByRole('list', { name: 'Needs attention' })).getAllByRole('listitem')
    expect(rows.map(r => within(r).queryAllByRole('button').map(b => b.textContent))).toEqual([['Answer'], ['Run again'], ['Assign an agent'], ['Review', 'Run'], [], []])
    expect(screen.getByRole('link', { name: '3 more in Tasks →' }).getAttribute('href')).toBe('/projects/WEB?tool=tasks')
  })

  it('gives someone who only reads the work the rows and no button', () => {
    show(answer(), { mayAct: false })
    expect(screen.getByText('Book the photographer')).toBeTruthy()
    expect(within(screen.getByRole('list', { name: 'Needs attention' })).queryAllByRole('button')).toEqual([])
  })

  it('runs a failed one again and reads the page again', async () => {
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Run again: Write the report' }))
    await waitFor(() => expect(h.refetch).toHaveBeenCalled())
    expect(h.runTask).toHaveBeenCalledWith({ taskId: 't2' })
  })

  it('says why a press was refused, that nothing changed, and tries again', async () => {
    h.runTask.mockRejectedValueOnce(Object.assign(new Error('A run of this task is already queued or under way'), { statusCode: 409 }))
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Run again: Write the report' }))
    const dialog = await screen.findByRole('dialog', { name: /Write the report wasn’t run/ })
    expect(dialog.textContent).toContain('already queued or under way. Nothing was changed.')
    expect(h.refetch).not.toHaveBeenCalled()
  })

  it('keeps a task for the person it was held for, once they can work here again, in one press', async () => {
    const lost = (worksHere: boolean) => answer({ attention: [{ kind: 'lostAccess', task: task(7, 'Ask for the prints'), agent, person: { userId: 'g1', name: 'Grower' }, worksHere }] })
    show(lost(true))
    fireEvent.click(screen.getByRole('button', { name: 'Keep it for Grower: Ask for the prints' }))
    await waitFor(() => expect(h.refetch).toHaveBeenCalled())
    expect(h.setTaskOnBehalfOf).toHaveBeenCalledWith({ taskId: 't7', userId: 'g1' })
    cleanup()
    show(lost(false))
    expect(screen.queryByRole('button', { name: /Keep it/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Choose someone: Ask for the prints' }))
    expect(at).toBe('/projects/WEB?tool=tasks&task=WEB-7&at=waiting')
  })

  it("assigns one of the project's agents", async () => {
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Assign an agent to Post the offers' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Wren' }))
    await waitFor(() => expect(h.updateTask).toHaveBeenCalledWith({ taskId: 't3', assignedAgentId: 'a1' }))
  })

  it('says there is no agent to assign where the project has none', () => {
    show(answer(), { agents: [] })
    const button = screen.getByRole('button', { name: 'Assign an agent to Post the offers' })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(screen.getByRole('dialog').textContent).toContain('One of its admins adds the first one in Members.')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens the changed words to be read on Review, and marks nothing read by itself (A10)', () => {
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Review: Choose the emails' }))
    expect(at).toBe('/projects/WEB?tool=tasks&task=WEB-4&at=waiting')
    expect(h.runTask).not.toHaveBeenCalled()
  })

  it("answers a request in hq's own card, with everything it wants to do", async () => {
    h.reads.getTaskSession = { data: { id: 's1' } }
    h.reads.getSessionPendingManifest = { data: {
      runId: 'r1', sessionId: 's1', summary: 'To ask the studio for a date.', pendingManifest: { tools: [{ name: 'send_email' }], bashPatterns: [{ pattern: 'curl studio.example' }] },
    } }
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Answer: Book the photographer' }))
    const dialog = screen.getByRole('dialog', { name: 'Book the photographer' })
    expect(dialog.textContent).toContain('curl studio.example')
    expect(dialog.textContent).toContain('To ask the studio for a date.')
    fireEvent.click(within(dialog).getByRole('button', { name: /^Approve/ }))
    await waitFor(() => expect(h.approveManifest).toHaveBeenCalledWith({ runId: 'r1', sessionId: 's1' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('says a request that could not be read was not read, never that it was answered', () => {
    h.reads.getTaskSession = { data: { id: 's1' } }
    h.reads.getSessionPendingManifest = { error: new Error('network') }
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Answer: Book the photographer' }))
    expect(screen.getByText('This request could not be read')).toBeTruthy()
    expect(screen.queryByText(/has been answered/)).toBeNull()
  })

  it('says when nothing does', () => {
    show(answer({ attention: [], more: 0 }))
    expect(screen.getByText('Nothing needs you')).toBeTruthy()
  })
})

describe('now @SC-2441', () => {
  it('counts tasks by status, and says who runs what for how long', () => {
    show(answer())
    const now = screen.getByRole('region', { name: 'Now' })
    expect(now.textContent).toContain('In progress 3')
    expect(within(now).getByRole('list', { name: 'Running' }).textContent).toBe('Brief supportRunningWren · 20 minutes')
  })

  it('offers New task in a project with none, to who may add one', () => {
    const none = answer({ counts: { BACKLOG: 0, TODO: 0, IN_PROGRESS: 0, DONE: 0, total: 0 }, running: [] })
    const onNewTask = vi.fn()
    show(none, { onNewTask })
    fireEvent.click(screen.getByRole('button', { name: 'New task' }))
    expect(onNewTask).toHaveBeenCalled()
    cleanup()
    show(none, { mayAct: false })
    expect(screen.getByTestId('work-empty').textContent).toBe('No tasks yet')
  })
})

describe('the read @SC-2441', () => {
  it("asks with the reader's own day", () => {
    show(answer())
    expect(h.asked.find(([op]) => op === 'getProjectOverview')?.[1]).toEqual({ projectId: 'p1', today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
  })
  it('that failed says so, never that nothing needs anyone', () => {
    h.reads = {}
    h.reads.getProjectOverview = { data: undefined, error: new Error('network') }
    render(<MemoryRouter><OverviewBody project={{ id: 'p1', key: 'WEB' }} home="/projects/WEB" agents={[]} mayAct /></MemoryRouter>)
    expect(screen.getByText('How the project is going could not be read')).toBeTruthy()
    expect(screen.queryByText('Nothing needs you')).toBeNull()
  })
})
