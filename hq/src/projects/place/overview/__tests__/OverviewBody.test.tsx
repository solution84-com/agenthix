// @vitest-environment jsdom
/** A project's Overview (roadmap.md RD13 to RD17): what it draws of the server's answer, who may press what, and what a failed press says. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))

const h = vi.hoisted(() => ({
  reads: {} as Record<string, unknown>, refetch: vi.fn(), runTask: vi.fn(), updateTask: vi.fn(), setTaskOnBehalfOf: vi.fn(), approveManifest: vi.fn(), rejectManifest: vi.fn(), dismissTaskRun: vi.fn(), finishProjectSprint: vi.fn(), reopen: vi.fn(), asked: [] as unknown[][],
}))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args: unknown) => { h.asked.push([op, args]); return { data: undefined, error: null, isLoading: false, dataUpdatedAt: Date.now(), refetch: h.refetch, ...(h.reads[op] as object) } },
  useAction: (op: 'runTask' | 'updateTask' | 'setTaskOnBehalfOf' | 'approveManifest' | 'rejectManifest' | 'dismissTaskRun' | 'finishProjectSprint') => h[op],
  getProjectOverview: 'getProjectOverview', getTaskSession: 'getTaskSession', getSessionPendingManifest: 'getSessionPendingManifest',
  getProjectQuestions: 'getProjectQuestions', getProjectSprints: 'getProjectSprints', getQuestion: 'getQuestion', dismissTaskRun: 'dismissTaskRun', finishProjectSprint: 'finishProjectSprint',
  answerQuestion: vi.fn(), dismissQuestion: vi.fn(), questionNotForMe: vi.fn(), reopenMyQuestion: h.reopen,
  runTask: 'runTask', updateTask: 'updateTask', setTaskOnBehalfOf: 'setTaskOnBehalfOf', approveManifest: 'approveManifest', rejectManifest: 'rejectManifest',
}))
vi.mock('../../../agents/avatarOf', () => ({ avatarOf: () => null }))
vi.mock('../../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => null }))
vi.mock('../../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import type { QuestionView } from '../../../../questions/operations'
import type { ProjectOverviewAnswer } from '../../../planning/overviewRead'
import type { NeedRow } from '../../../work/needs'
import type { WorkRow } from '../../../work/workTypes'
import { OverviewBody } from '../OverviewBody'

const agent = { id: 'a1', name: 'Wren', handle: 'wren' }
const task = (n: number, title: string) => ({ id: `t${n}`, key: `WEB-${n}`, title })
const since = new Date(Date.now() - 20 * 60_000)
const project = { id: 'p1', key: 'WEB', name: 'Web' }
const own = { project, mine: true, mayDismiss: false, whose: 'Olive' }
const ROWS: NeedRow[] = [
  { ...own, kind: 'asks', task: task(1, 'Book the photographer'), agent, ask: 'approval', since, why: 'Awaiting tool approval' },
  { ...own, mayDismiss: true, kind: 'failed', task: task(2, 'Write the report'), agent, since, why: 'The export came back empty' },
  { ...own, kind: 'noAgent', task: task(3, 'Post the offers') },
  { ...own, kind: 'held', task: task(4, 'Choose the emails'), agent, changedBy: 'Leader', since },
]
const row = (n: number, title: string, more: Partial<WorkRow> = {}): WorkRow => ({
  ...task(n, title), project, parentId: null, state: 'IN_PROGRESS', due: null, lateDays: 0, atRisk: null, owner: { you: true, userId: 'u1', name: 'Olive', avatarUrl: null }, agent: null, connected: null, doing: null,
  lastHeard: null, mine: true, whose: 'Sam', waitsFor: null, subtasks: null, quietDays: null, notInSprint: false, beneath: [], ...more,
})
const NO_COUNTS = { running: 0, waiting: 0, late: 0, latestBy: 0, dueThisWeek: 0, dueToday: 0 }
const WORK = {
  now: { rows: [row(6, 'Brief support', { agent: { ...agent, avatarUrl: null }, doing: 'running' }), row(7, 'Call the printer', { lateDays: 2, due: '2020-01-08' })], more: 0 },
  next: { rows: [row(8, 'Send the invites', { state: 'TODO', due: '2039-01-01' }), row(9, 'Sort the photos', { state: 'TODO' })], more: 3 },
  counts: { ...NO_COUNTS, running: 1, late: 1, latestBy: 2 },
}
const question = (id: string, more: Partial<QuestionView> = {}) => ({
  id, title: `Question ${id}`, why: 'It waits.', options: [], several: false, recommendedIds: [], estimateMinutes: 5, neededBy: null, holdsUpWork: false, heldUpMinutes: null, askedAt: null, askedBy: 'Wren',
  project, task: null, forMe: true, forName: 'Olive', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false, closed: false, plan: null, createdAt: '2026-12-20T00:00:00Z', ...more,
})
const COUNTS = { BACKLOG: 1, TODO: 2, IN_PROGRESS: 3, DONE: 4, total: 10 }
const answer = (patch: Partial<ProjectOverviewAnswer> = {}): ProjectOverviewAnswer => ({
  milestones: {
    ours: [{ milestone: { id: 'm2', key: 'WEB-9', name: 'Launch', date: '2040-05-28', released: false, releasedAt: null, project: { id: 'p1', key: 'WEB', name: 'Web' } }, total: { done: 1, total: 2, atRisk: 0 }, split: { here: { done: 1, total: 2 }, others: null }, unseen: 0, movedFrom: '2040-05-01' }],
    others: [{ milestone: { name: 'Spring sale', date: null, released: false, address: 'a'.repeat(32) }, total: { done: 9, total: 34, atRisk: 1 }, split: { here: { done: 1, total: 11 }, others: { done: 8, total: 23 } }, unseen: 4, movedFrom: null }],
  },
  needs: ROWS, counts: COUNTS, work: WORK, ...patch,
})

let at = ''
function Where() { const l = useLocation(); at = l.pathname + l.search; return null }
const show = (data: ProjectOverviewAnswer | undefined, props: Partial<Parameters<typeof OverviewBody>[0]> = {}) => {
  h.reads.getProjectOverview = { data }
  h.reads.getProjectQuestions ??= { data: { questions: [], answered: 0, withdrawn: 0 } }
  return render(page(props))
}
const page = (props: Partial<Parameters<typeof OverviewBody>[0]> = {}) => (
  <MemoryRouter initialEntries={['/projects/WEB']}>
    <Where />
    <Routes><Route path="*" element={<OverviewBody project={{ id: 'p1', key: 'WEB' }} home="/projects/WEB" agents={[{ ...agent, role: null, avatarUrl: null }]} mayAct {...props} />} /></Routes>
  </MemoryRouter>
)

beforeEach(() => { h.reads = {}; h.asked = []; for (const f of [h.refetch, h.runTask, h.updateTask, h.setTaskOnBehalfOf, h.approveManifest, h.dismissTaskRun, h.finishProjectSprint, h.reopen]) f.mockReset().mockResolvedValue(undefined) })
afterEach(cleanup)

describe('on track @SC-2441', () => {
  it('puts this project’s own milestones before the others it is part of, each with its one total, both sides of it, and how many are at risk', () => {
    show(answer())
    const group = (name: string) => within(screen.getByRole('region', { name })).getByRole('link')
    const ours = group('This project’s milestones'), hidden = group('Other milestones we’re part of')
    expect(ours.textContent).toMatch(/^LaunchWEB-9 · 28 May 2040 · in .* · was 1 May 20401 of 2 doneThis project1 of 2Other projectsNone$/)
    expect(ours.getAttribute('href')).toBe('/milestones/WEB-9')
    expect(hidden.textContent).toBe('Spring sale1 at riskAnother project · No date9 of 34 doneThis project1 of 11Other projects8 of 23')
    expect(hidden.getAttribute('href')).toBe(`/milestones/${'a'.repeat(32)}`)
    expect(screen.getAllByRole('heading').map(h => h.textContent).filter(t => /[Mm]ilestones/.test(t ?? ''))).toEqual(['Milestones', 'This project’s milestones', 'Other milestones we’re part of'])
  })
  it('leaves out a group with none, and the whole where both have none', () => {
    const { ours } = answer().milestones
    show(answer({ milestones: { ours, others: [] } }))
    expect(screen.queryByText('Other milestones we’re part of')).toBeNull()
    cleanup()
    show(answer({ milestones: { ours: [], others: [] } }))
    expect(screen.queryByText('Milestones')).toBeNull()
  })
})

const issues = () => within(screen.getByRole('region', { name: 'Issues' }))

describe('questions and issues @SC-2441', () => {
  it('puts a request for an okay under Questions, and what stopped under Issues, each with what settles it', () => {
    show(answer())
    const buttons = (region: string) => within(screen.getByRole('region', { name: region })).getAllByRole('listitem').map(r => within(r).queryAllByRole('button').map(b => b.textContent))
    expect(buttons('Questions')).toEqual([['Answer']])
    expect(buttons('Issues')).toEqual([['Run again', 'Dismiss'], ['Assign an agent'], ['Review', 'Run']])
    expect(screen.getByRole('button', { name: /^Need you/ }).textContent).toBe('Need you4All hold up work')
  })

  it("lists the reader's own questions, then those that wait for others with whose they are, and those answered", () => {
    h.reads.getProjectQuestions = { data: { questions: [question('a', { holdsUpWork: true }), question('b', { forMe: false, forName: 'Sam' })], answered: 2 } }
    show(answer({ needs: [] }))
    const region = within(screen.getByRole('region', { name: 'Questions' }))
    expect(region.getByText('1 to answer · about 5 min')).toBeTruthy()
    expect(region.getByRole('heading', { name: 'Waiting for others' })).toBeTruthy()
    expect(region.getByText('Waiting for Sam.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Need you/ }).textContent).toBe('Need you1It holds up work')
    expect(region.getByRole('button', { name: 'Answered · 2' }).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(region.getByRole('button', { name: 'Answered · 2' }))
    expect(h.asked).toContainEqual(['getProjectQuestions', { projectId: 'p1', answered: true, shown: 50 }])
  })

  it('shows more settled questions, fifty at a time, and none is out of reach', () => {
    h.reads.getProjectQuestions = { data: { questions: [question('a')], answered: 70, withdrawn: 0 } }
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Answered · 70' }))
    fireEvent.click(screen.getByRole('button', { name: /^Show 20 more/ }))
    expect(h.asked).toContainEqual(['getProjectQuestions', { projectId: 'p1', answered: true, shown: 100 }])
    expect(screen.queryByRole('button', { name: /^Show .* more/ })).toBeNull()
  })

  it('goes on above, once, when it is taken back from the settled ones, and what is read last wins', async () => {
    const answered = question('a', { state: 'ANSWERED', mayUndo: true, settledAt: '2026-12-24T01:00:00.000Z', answer: { optionIds: [], options: [], text: 'Yes' } })
    h.reads.getProjectQuestions = { data: { questions: [answered], answered: 1, withdrawn: 0 }, dataUpdatedAt: Date.now() - 1_000 }
    h.reopen.mockResolvedValue({ ...answered, state: 'OPEN', mayUndo: false, settledAt: null, answer: null })
    const { rerender } = show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Answered · 1' }))
    const before = h.refetch.mock.calls.length
    fireEvent.click(screen.getAllByRole('button', { name: /^Undo/ }).at(-1)!)
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Question a'))
    expect(screen.getAllByRole('button', { name: /^Question a/ })).toHaveLength(1)
    expect(document.activeElement?.closest('[data-question="a"]')).not.toBeNull()
    expect(screen.getAllByRole('button', { name: 'Answer' })).toHaveLength(1)
    h.reads.getProjectQuestions = { data: { questions: [{ ...answered, state: 'WITHDRAWN', answer: null, mayUndo: false, withdrawnReason: 'Sold out' }, question('b', { state: 'WITHDRAWN' })], answered: 0, withdrawn: 2 }, dataUpdatedAt: Date.now() + 60_000 }
    rerender(page())
    expect(screen.getByRole('button', { name: 'Withdrawn · 2' })).toBeTruthy()
    expect(await screen.findAllByText('The agent withdrew it: Sold out')).not.toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(h.refetch.mock.calls.length).toBeGreaterThan(before)
  })

  describe('taken back from the settled ones', () => {
    const answered = question('a', { state: 'ANSWERED', mayUndo: true, settledAt: '2026-12-24T01:00:00.000Z', answer: { optionIds: [], options: [], text: 'Yes' } })
    const waiting = { ...answered, state: 'OPEN' as const, mayUndo: false, settledAt: null, answer: null }
    const settledIs = (questions: unknown[], more: object = {}) => { h.reads.getProjectQuestions = { data: { questions, answered: 1, withdrawn: 0 }, dataUpdatedAt: Date.now() - 1_000, ...more } }

    it('goes to it again when the same one is taken back twice', async () => {
      settledIs([answered]); h.reopen.mockResolvedValue(waiting)
      const { rerender } = show(answer())
      fireEvent.click(screen.getByRole('button', { name: 'Answered · 1' }))
      for (const time of [1, 2]) {
        const undo = screen.getAllByRole('button', { name: /^Undo/ }).at(-1)!; undo.focus(); fireEvent.click(undo)
        await waitFor(() => expect(document.activeElement?.closest('[data-question="a"]')).not.toBeNull())
        expect(h.reopen).toHaveBeenCalledTimes(time)
        // Answered once more, and read again.
        settledIs([answered], { dataUpdatedAt: Date.now() + time * 60_000 }); h.reopen.mockResolvedValue(waiting); rerender(page())
      }
    })

    it('leaves the person where they went on writing meanwhile', async () => {
      settledIs([answered, question('b')]); let done = (_: unknown) => {}
      h.reopen.mockReturnValue(new Promise(r => { done = r }))
      show(answer())
      fireEvent.click(screen.getByRole('button', { name: 'Answered · 1' }))
      fireEvent.click(screen.getAllByRole('button', { name: /^Question b/ })[0]!)
      const box = screen.getAllByRole('textbox')[0]!
      fireEvent.click(screen.getAllByRole('button', { name: /^Undo/ }).at(-1)!)
      box.focus(); await act(async () => { done(waiting) })
      expect(document.activeElement).toBe(box)
    })

    it('goes to it once: one that leaves the list and comes back later takes nobody from what they write', async () => {
      const b = question('b')
      settledIs([answered, b]); h.reopen.mockResolvedValue(waiting)
      const { rerender } = show(answer())
      fireEvent.click(screen.getByRole('button', { name: 'Answered · 1' }))
      fireEvent.click(screen.getAllByRole('button', { name: /^Undo/ }).at(-1)!)
      await waitFor(() => expect(document.activeElement?.closest('[data-question="a"]')).not.toBeNull())
      fireEvent.click(screen.getAllByRole('button', { name: /^Question b/ })[0]!)
      const box = screen.getAllByRole('textbox')[0]!
      box.focus()
      settledIs([b], { dataUpdatedAt: Date.now() + 60_000 }); rerender(page())
      expect(screen.queryByRole('button', { name: /^Question a/ })).toBeNull()
      settledIs([waiting, b], { dataUpdatedAt: Date.now() + 120_000 }); rerender(page())
      expect(screen.getAllByRole('button', { name: /^Question a/ })).not.toHaveLength(0)
      expect(document.activeElement).toBe(box)
    })

    it('carries nothing over to another project', async () => {
      settledIs([answered]); h.reopen.mockResolvedValue(waiting)
      const { rerender } = show(answer())
      fireEvent.click(screen.getByRole('button', { name: 'Answered · 1' }))
      fireEvent.click(screen.getAllByRole('button', { name: /^Undo/ }).at(-1)!)
      await waitFor(() => expect(document.activeElement?.closest('[data-question="a"]')).not.toBeNull())
      settledIs([question('b')], { dataUpdatedAt: Date.now() - 1_000 }); rerender(page({ project: { id: 'p2', key: 'SHOP' } }))
      expect(screen.getAllByRole('button', { name: /^Question b/ })).not.toHaveLength(0)
      expect(screen.queryByRole('button', { name: /^Question a/ })).toBeNull()
    })
  })

  it('never counts a withdrawn question as answered', () => {
    h.reads.getProjectQuestions = { data: { questions: [], answered: 2, withdrawn: 1 } }
    show(answer())
    expect(screen.getByRole('button', { name: 'Answered or withdrawn · 3' })).toBeTruthy()
    cleanup()
    h.reads.getProjectQuestions = { data: { questions: [], answered: 0, withdrawn: 1 } }
    show(answer())
    expect(screen.getByRole('button', { name: 'Withdrawn · 1' })).toBeTruthy()
  })

  it('gives someone who only reads the work the rows and no button', () => {
    show(answer(), { mayAct: false })
    expect(screen.getByText('Book the photographer')).toBeTruthy()
    expect(issues().queryAllByRole('button')).toEqual([])
  })

  it('counts nothing while the questions are unread, and says so, instead of a number too low', () => {
    h.reads.getProjectQuestions = { data: undefined, error: new Error('network') }
    show(answer())
    expect(screen.getByText('Not all of it could be read')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Need you/ })).toBeNull()
  })

  it('shows neither with nothing in them, and says so in the count', () => {
    show(answer({ needs: [] }))
    expect(screen.queryByRole('region', { name: 'Issues' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Questions' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Need you/ })).toBeNull()
    expect(screen.getByText('Nothing waits for you')).toBeTruthy()
  })

  it('runs a failed one again, or dismisses it, and reads the page again', async () => {
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: 'Run again: Write the report' }))
    await waitFor(() => expect(h.refetch).toHaveBeenCalledTimes(1))
    expect(h.runTask).toHaveBeenCalledWith({ taskId: 't2' })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss: Write the report' }))
    await waitFor(() => expect(h.refetch).toHaveBeenCalledTimes(2))
    expect(h.dismissTaskRun).toHaveBeenCalledWith({ taskId: 't2' })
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
    const lost = (worksHere: boolean) => answer({ needs: [{ ...own, kind: 'lostAccess', task: task(7, 'Ask for the prints'), agent, person: { userId: 'g1', name: 'Grower' }, worksHere }] })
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
    await waitFor(() => expect(h.updateTask).toHaveBeenCalledWith({ taskId: 't3', assignedAgentId: 'a1', agentSeen: 'none' }))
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
})

describe('now, next and the counts @SC-2441', () => {
  it('lists what is in progress with who has it, and what is next by its date, then those with none', () => {
    show(answer())
    const now = within(screen.getByRole('region', { name: 'Now' })), next = within(screen.getByRole('region', { name: 'Next' }))
    expect(now.getAllByRole('link').map(l => l.textContent)).toEqual(['Brief supportWren · Running', 'Call the printerYou2 days late'])
    expect(now.getAllByRole('link')[0]!.getAttribute('href')).toBe('/projects/WEB?tool=tasks&task=WEB-6')
    expect(next.getAllByRole('heading').map(x => x.textContent)).toEqual(['Next', 'Later', 'No date'])
    expect(next.getByRole('link', { name: '3 more in Tasks' }).getAttribute('href')).toBe('/projects/WEB?tool=tasks')
  })

  it('goes to the first late task from its count, wherever it is listed', () => {
    show(answer())
    fireEvent.click(screen.getByRole('button', { name: /^Late/ }))
    expect(document.activeElement?.textContent).toContain('Call the printer')
    fireEvent.click(screen.getByRole('button', { name: /^Running now/ }))
    expect(document.activeElement?.textContent).toBe('Now')
  })

  it('says nothing of runs or what needs anyone to who has its tasks and not its work', () => {
    show(answer({ needs: [] }), { mayAct: false, seesWork: false })
    expect(screen.queryByText('Need you')).toBeNull()
    expect(screen.queryByText('Running now')).toBeNull()
    expect(screen.getByText('Late')).toBeTruthy()
  })

  it('has the running sprint in the place of Due this week, with its goal, and finishes it for who plans', async () => {
    const counts = { BACKLOG: 0, TODO: 0, IN_PROGRESS: 0, DONE: 4, total: 4 }
    const current = { id: 's4', projectId: 'p1', number: 4, title: 'Sprint 4', name: null, goal: 'Open the shop', startDate: new Date(), finishDate: new Date(), daysLeft: 3, daysOverdue: 0, counts, status: 'current' }
    h.reads.getProjectSprints = { data: { current, upcoming: [], past: [], lengthDays: 14, mayPlanAhead: false } }
    show(answer(), { mayPlan: true })
    expect(screen.queryByText('Due this week')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /4 of 4 done/ }))
    expect(document.activeElement?.textContent).toBe('Sprint 4')
    expect(screen.getByRole('link', { name: 'See its tasks' }).getAttribute('href')).toBe('/projects/WEB?tool=sprints')
    expect(screen.getByText('Open the shop')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Finish sprint…' }))
    await waitFor(() => expect(h.finishProjectSprint).toHaveBeenCalledWith({ projectId: 'p1', sprintId: 's4', unfinished: undefined }))
    cleanup()
    show(answer(), { mayPlan: false })
    expect(screen.queryByRole('button', { name: 'Finish sprint…' })).toBeNull()
  })

  it('offers New task in a project with none, to who may add one', () => {
    const none = answer({ needs: [], counts: { BACKLOG: 0, TODO: 0, IN_PROGRESS: 0, DONE: 0, total: 0 }, work: { now: { rows: [], more: 0 }, next: { rows: [], more: 0 }, counts: NO_COUNTS } })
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
    expect(h.asked.find(([op]) => op === 'getProjectOverview')?.[1]).toEqual({ projectId: 'p1', today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), since: expect.stringMatching(/T/) })
  })
  it('that failed says so, never that nothing needs anyone', () => {
    h.reads = {}
    h.reads.getProjectOverview = { data: undefined, error: new Error('network') }
    render(<MemoryRouter><OverviewBody project={{ id: 'p1', key: 'WEB' }} home="/projects/WEB" agents={[]} mayAct /></MemoryRouter>)
    expect(screen.getByText('How the project is going could not be read')).toBeTruthy()
    expect(screen.queryByText('Nothing waits for you')).toBeNull()
  })
})
