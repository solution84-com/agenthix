// @vitest-environment jsdom
/** The person's questions over the page they are on: answered there, one after another. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { QuestionView } from '../operations'

const h = vi.hoisted(() => ({
  list: undefined as unknown[] | undefined, error: null as unknown, answer: vi.fn(), dismiss: vi.fn(), one: vi.fn(), read: undefined as unknown,
}))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: unknown) => (op === h.one ? { data: h.read } : { data: h.list, dataUpdatedAt: 1, error: h.error, isError: !!h.error, refetch: vi.fn() }),
  getMyQuestions: {}, answerQuestion: h.answer, dismissQuestion: h.dismiss, questionNotForMe: vi.fn(), reopenMyQuestion: vi.fn(), getQuestion: h.one,
}))

import { QuestionsPanel } from '../components/QuestionsPanel'

const q = (id: string, over: Partial<QuestionView> = {}): QuestionView => ({
  id, title: `Question ${id}`, why: `Why ${id}`, options: [], several: false, recommendedIds: [], estimateMinutes: 3, neededBy: null, holdsUpWork: true, heldUpMinutes: null, askedAt: null, askedBy: 'Codex, for Sam',
  project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: true, forName: 'avery', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false, closed: false,
  createdAt: '2026-12-24T00:00:00.000Z', ...over,
})
const show = () => render(<MemoryRouter><QuestionsPanel /></MemoryRouter>)
const open = () => screen.getAllByRole('button', { expanded: true }).map(b => b.textContent)
// Ends the last press's focus keeper too: its timer would otherwise fire once the page is gone.
afterEach(() => { cleanup(); fireEvent.pointerDown(document); vi.clearAllMocks(); h.list = undefined; h.error = null; h.read = undefined })

describe('the questions panel @SC-2675', () => {
  it('opens the first, sends its answer, then opens the next and keeps the answered one with its Undo', async () => {
    h.list = [q('b', { holdsUpWork: false }), q('a')]
    h.answer.mockResolvedValue(q('a', { state: 'ANSWERED', answer: { optionIds: [], options: [], text: 'Yes, in March' }, mayUndo: true }))
    show()
    expect(screen.getByText('2 to answer · about 6 min')).toBeTruthy()
    expect(open()).toEqual([expect.stringContaining('Question a')])
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Yes, in March' } })
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await waitFor(() => expect(open()).toEqual([expect.stringContaining('Question b')]))
    expect(h.answer).toHaveBeenCalledWith(expect.objectContaining({ questionId: 'a', text: 'Yes, in March' }))
    expect(screen.getByRole('button', { name: 'Undo: Question a' })).toBeTruthy()
    expect(screen.getByText('1 to answer · about 3 min')).toBeTruthy()
  })

  it('keeps the question being answered open, and where it is, when a more urgent one comes in', () => {
    h.list = [q('b', { holdsUpWork: false })]
    const { rerender } = show()
    h.list = [q('a'), q('b', { holdsUpWork: false })]
    rerender(<MemoryRouter><QuestionsPanel /></MemoryRouter>)
    expect(open()).toEqual([expect.stringContaining('Question b')])
    expect(screen.getAllByRole('listitem').map(e => e.querySelector('h3')?.textContent)).toEqual([expect.stringContaining('Question b'), expect.stringContaining('Question a')])
  })

  it('leaves them where they went while an answer was on its way', async () => {
    h.list = [q('a'), q('b'), q('c')]
    let sent: (v: unknown) => void = () => {}
    h.answer.mockReturnValue(new Promise(done => { sent = done }))
    show()
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Yes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('button', { name: /^Question c/ }))
    const box = screen.getByLabelText('Your answer')
    box.focus()
    sent(q('a', { state: 'ANSWERED', answer: { optionIds: [], options: [], text: 'Yes' }, mayUndo: true }))
    await screen.findByRole('button', { name: 'Undo: Question a' })
    expect(open()).toEqual([expect.stringContaining('Question c')])
    expect(document.activeElement).toBe(box)
  })

  it('says why an answer its agent has read already has no Undo', async () => {
    h.list = [q('a')]
    h.answer.mockResolvedValue(q('a', { state: 'ANSWERED', answer: { optionIds: [], options: [], text: 'Yes' }, mayUndo: false }))
    show()
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Yes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    expect(await screen.findByText('Its agent has read this already, so it can’t be undone.')).toBeTruthy()
  })

  it('says that none wait only once they are read', () => {
    const { unmount } = show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    expect(screen.queryByText('No questions wait for you.')).toBeNull()
    unmount()
    h.list = []
    show()
    expect(screen.getByText('No questions wait for you.')).toBeTruthy()
  })

  it('says so when they could not be read, with a way to try again', () => {
    h.error = Object.assign(new Error('no'), { statusCode: 500 })
    show()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText('No questions wait for you.')).toBeNull()
  })
})
