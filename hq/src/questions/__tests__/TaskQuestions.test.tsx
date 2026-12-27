// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { QuestionView } from '../operations'

const h = vi.hoisted(() => ({ list: [] as unknown[], dismiss: vi.fn(), answer: vi.fn(), one: vi.fn(), read: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: unknown) => ({ data: op === h.one ? h.read : h.list, dataUpdatedAt: 1, error: null, refetch: vi.fn() }), getTaskQuestions: {},
  answerQuestion: h.answer, dismissQuestion: h.dismiss, questionNotForMe: vi.fn(), reopenMyQuestion: vi.fn(), getQuestion: h.one,
}))

import { TaskQuestions } from '../components/TaskQuestions'

const q = (id: string, over: Partial<QuestionView> = {}): QuestionView => ({
  id, title: `Question ${id}`, why: `Why ${id}`, options: [], several: false, recommendedIds: [], estimateMinutes: null, neededBy: null, holdsUpWork: true, heldUpMinutes: null, askedAt: null, askedBy: 'Codex, for Sam',
  project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: true, forName: 'avery', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false, closed: false,
  createdAt: '2026-12-24T00:00:00.000Z', ...over,
})
const show = () => render(<MemoryRouter><TaskQuestions taskId="t1" /></MemoryRouter>)
const open = () => screen.getAllByRole('button', { expanded: true }).map(b => b.textContent)
afterEach(() => { cleanup(); vi.clearAllMocks(); h.read = undefined })

describe('the questions on a task @SC-2659', () => {
  it("opens the reader's own first, and the next of theirs once that is settled", async () => {
    h.list = [q('a', { forMe: false, forName: 'Priya', createdAt: '2026-12-20T00:00:00.000Z' }), q('b'), q('c', { holdsUpWork: false })]
    h.dismiss.mockResolvedValue(q('b', { state: 'DISMISSED', mayUndo: true }))
    show()
    expect(screen.getAllByRole('heading', { level: 3 }).map(e => e.textContent)).toEqual([expect.stringContaining('Question b'), expect.stringContaining('Question c'), expect.stringContaining('Question a')])
    expect(open()).toEqual([expect.stringContaining('Question b')])
    expect(screen.getByTestId('waits-for').textContent).toBe('Waiting for you and Priya')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(open()).toEqual([expect.stringContaining('Question c')]))
    expect(screen.getByRole('button', { name: 'Undo: Question b' })).toBeTruthy()
    expect(screen.getByTestId('waits-for').textContent).toBe('Waiting for Priya')
  })

  it('says why an answer was refused, and keeps what was written, when it was closed elsewhere meanwhile', async () => {
    h.list = [q('a'), q('b')]
    h.one.mockResolvedValue(q('a', { state: 'CLOSED' as QuestionView['state'] }))
    h.answer.mockImplementation(async () => { h.list = [q('b')]; throw Object.assign(new Error('It was closed. Nothing was changed.'), { statusCode: 409 }) })
    show()
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Ask next door' } })
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    expect(await screen.findByText('It was closed. Nothing was changed.')).toBeTruthy()
    expect(open()).toEqual([expect.stringContaining('Question a')])
    await waitFor(() => expect(screen.getByText('Ask next door').tagName).toBe('P'))
  })

  it('keeps one closed elsewhere while the person writes, with what they had written, also when it was the only one', () => {
    h.list = [q('only')]
    h.read = q('only')
    const { rerender } = show()
    screen.getByLabelText('Your answer').focus()
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Half a thought' } })
    h.list = []
    h.read = q('only', { state: 'CLOSED', answer: { optionIds: [], options: [], text: 'Green' } })
    rerender(<MemoryRouter><TaskQuestions taskId="t1" /></MemoryRouter>)
    expect(screen.getByText('Answered in chat: Green')).toBeTruthy()
    expect(document.activeElement?.textContent).toContain('Question only')
    expect(screen.getByText('Half a thought').tagName).toBe('P')
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('takes no room once none is open', () => {
    h.list = [q('a', { state: 'ANSWERED' })]
    expect(show().container.textContent).toBe('')
  })
})
