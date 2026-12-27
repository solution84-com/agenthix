// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { QuestionView } from '../operations'

const h = vi.hoisted(() => ({ answer: vi.fn(), dismiss: vi.fn(), sendBack: vi.fn(), reopen: vi.fn(), read: vi.fn() }))
vi.mock('wasp/client/operations', () => ({ answerQuestion: h.answer, dismissQuestion: h.dismiss, questionNotForMe: h.sendBack, reopenMyQuestion: h.reopen, getQuestion: h.read }))

import { setCommentDraft } from '../../projects/commentDraft'
import { QuestionCard } from '../components/QuestionCard'

const question: QuestionView = {
  id: 'q1', title: 'Which plan?', why: 'The page waits for it.', options: [{ id: '1', label: 'Keep it' }, { id: '2', label: 'Drop it', detail: 'Nobody uses it' }],
  several: false, recommendedIds: ['2'], estimateMinutes: 5, neededBy: null, holdsUpWork: true, heldUpMinutes: null, askedAt: 'https://example.com/chat', askedBy: 'You, via Codex',
  project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: true, forName: 'avery', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false, closed: false,
  createdAt: '2026-12-24T00:00:00.000Z',
}
const changed = vi.fn()
const card = (over: Partial<QuestionView> = {}, open = true) => (
  <MemoryRouter><QuestionCard q={{ ...question, ...over }} open={open} onToggle={() => {}} onChanged={changed} /></MemoryRouter>
)
const send = () => screen.getByRole('button', { name: 'Answer' }) as HTMLButtonElement
afterEach(() => { cleanup(); vi.clearAllMocks(); setCommentDraft('question:q1', ''); setCommentDraft('question-option:q1', '') })

describe("a question's card @SC-2658", () => {
  it('shows short badges, and says them in full to a screen reader', () => {
    const name = () => screen.getByRole('button', { name: /^Which plan/ }).textContent
    const { rerender } = render(card({ heldUpMinutes: 360 }, false))
    expect(screen.getByText('Blocks 6 h').getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByRole('button', { name: /Holding up about 6 hours of work\. *About 5 minutes of your time\./ })).toBeTruthy()
    rerender(card({ holdsUpWork: false }, false))
    expect(name()).toContain('Takes 5 min')
    expect(name()).not.toMatch(/Blocks|Holding up/)
  })

  it('sends the chosen option with a note', async () => {
    h.answer.mockResolvedValue({ ...question, state: 'ANSWERED' })
    render(card())
    expect(send().disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Drop it.*Recommended/ }))
    fireEvent.change(screen.getByLabelText('Add a note, if you like'), { target: { value: ' after May ' } })
    fireEvent.click(send())
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ questionId: 'q1', optionIds: ['2'], text: 'after May' }))
    await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ state: 'ANSWERED' })))
  })

  it('lets them choose several where it says so, sends them all, and gives them back on Undo', async () => {
    const several = { several: true, recommendedIds: ['1', '2'], options: [...question.options, { id: '3', label: 'Ask again' }] }
    const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement
    h.answer.mockResolvedValue({ ...question, ...several, state: 'ANSWERED' })
    const { rerender } = render(card(several))
    expect(screen.getByRole('group', { name: 'Which plan? Choose any that apply' })).toBeTruthy()
    expect(screen.getAllByText('Recommended')).toHaveLength(2)
    expect(screen.queryByRole('radio')).toBeNull()
    for (const name of [/Ask again/, /Drop it/, /Keep it/, /Drop it/]) fireEvent.click(box(name))
    expect([box(/Keep it/).checked, box(/Drop it/).checked, box(/Ask again/).checked]).toEqual([true, false, true])
    fireEvent.click(send())
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ questionId: 'q1', optionIds: ['1', '3'], text: null }))
    await waitFor(() => expect(changed).toHaveBeenCalled())
    h.reopen.mockResolvedValue({ ...question, ...several })
    rerender(card({ ...several, state: 'ANSWERED', mayUndo: true, answer: { optionIds: ['1', '3'], options: ['Keep it', 'Ask again'], text: null } }))
    expect(screen.getByText('You answered: Keep it; Ask again')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2))
    rerender(card(several))
    expect([box(/Keep it/).checked, box(/Drop it/).checked, box(/Ask again/).checked]).toEqual([true, false, true])
    fireEvent.click(box(/Keep it/)); fireEvent.click(box(/Ask again/))
    expect(send().disabled).toBe(true)
  })

  it('keeps every box ticked when the answer is not sent, and says what was ticked when it is withdrawn', async () => {
    const several = { several: true, recommendedIds: ['1'], options: [...question.options, { id: '3', label: 'Ask again' }] }
    h.answer.mockRejectedValue(new Error('no'))
    const { rerender } = render(card(several))
    fireEvent.click(screen.getByRole('checkbox', { name: /Ask again/ })); fireEvent.click(screen.getByRole('checkbox', { name: 'Keep it Recommended' }))
    fireEvent.click(send())
    await waitFor(() => expect(screen.getByText('Your answer was not sent')).toBeTruthy())
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2)
    rerender(card({ ...several, state: 'WITHDRAWN', withdrawnReason: null }))
    expect(screen.getByText('Keep it; Ask again')).toBeTruthy()
  })

  it('gives the keyboard the first option when they choose none after all', () => {
    render(card())
    fireEvent.click(screen.getByRole('radio', { name: /Drop it/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Choose none of these' }))
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Keep it/ }))
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0)
  })

  it('shows links in what it says as links, a page of Agenthix by its path, and never loads an image or a script address by itself', () => {
    const { container } = render(card({ why: 'See [Plan Sprint 5](/projects/SHOP/sprints/s5/plan) or https://example.com/a.\n\n![Chart](https://example.com/c.png)\n\n[Press](javascript:alert(1))' }))
    const plan = screen.getByRole('link', { name: 'Plan Sprint 5' })
    expect(plan.getAttribute('href')).toBe('/projects/SHOP/sprints/s5/plan')
    expect(plan.getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.getByRole('link', { name: 'https://example.com/a' })).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
    expect(container.innerHTML).not.toContain('javascript:')
  })

  it('keeps what was written when the answer is not sent, and says so', async () => {
    h.answer.mockRejectedValue(new Error('no'))
    render(card())
    fireEvent.change(screen.getByLabelText('Or answer in your own words'), { target: { value: 'Neither' } })
    fireEvent.click(send())
    await waitFor(() => expect(screen.getByText('Your answer was not sent')).toBeTruthy())
    expect((screen.getByLabelText('Or answer in your own words') as HTMLTextAreaElement).value).toBe('Neither')
    expect(changed).not.toHaveBeenCalled()
  })

  it('refused, shows the question as it is now, and leaves the keyboard on its line', async () => {
    h.answer.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 403, data: { message: 'Shop is closed.' } }))
    h.read.mockResolvedValue({ ...question, closed: true })
    const { rerender } = render(card())
    fireEvent.change(screen.getByLabelText('Or answer in your own words'), { target: { value: 'Neither' } })
    fireEvent.click(send())
    await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ closed: true }), true))
    rerender(card({ closed: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /Which plan/ })))
  })

  it('keeps on screen what was written when it is closed elsewhere meanwhile', () => {
    const { rerender } = render(card())
    fireEvent.change(screen.getByLabelText('Or answer in your own words'), { target: { value: 'Half a thought' } })
    rerender(card({ state: 'CLOSED', answer: { optionIds: ['1'], options: ['Keep it'], text: null } }))
    expect(screen.getByText('Answered in chat: Keep it')).toBeTruthy()
    expect(screen.getByText('Half a thought')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('says one was withdrawn, with why, and keeps what was written', () => {
    const { rerender } = render(card())
    fireEvent.change(screen.getByLabelText('Or answer in your own words'), { target: { value: 'Half a thought' } })
    rerender(card({ state: 'WITHDRAWN', withdrawnReason: 'The venue decided it' }))
    expect(screen.getByText('The agent withdrew it: The venue decided it')).toBeTruthy()
    expect(screen.getByText('Half a thought')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByText(/Blocks/)).toBeNull()
  })

  it('says so when an answer meets one withdrawn a moment before, and loses nothing', async () => {
    h.answer.mockRejectedValue(Object.assign(new Error('The agent that asked has withdrawn it'), { statusCode: 409 }))
    h.read.mockResolvedValue({ ...question, state: 'WITHDRAWN', withdrawnReason: null })
    render(card())
    fireEvent.change(screen.getByLabelText('Or answer in your own words'), { target: { value: 'Half a thought' } })
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ state: 'WITHDRAWN' }), true))
    expect((screen.getByLabelText('Or answer in your own words') as HTMLTextAreaElement).value).toBe('Half a thought')
  })

  it('sends one back that is for someone else', async () => {
    h.sendBack.mockResolvedValue({ ...question, state: 'NOT_THEIRS' })
    render(card())
    fireEvent.click(screen.getByRole('button', { name: 'Not me' }))
    await waitFor(() => expect(h.sendBack).toHaveBeenCalledWith({ questionId: 'q1' }))
  })

  it('dismisses, and takes a settled one back', async () => {
    h.dismiss.mockResolvedValue({ ...question, state: 'DISMISSED' })
    h.reopen.mockResolvedValue(question)
    const { rerender } = render(card())
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(h.dismiss).toHaveBeenCalledWith({ questionId: 'q1' }))
    rerender(card({ state: 'DISMISSED', mayUndo: true }, false))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo: Which plan?' }).getAttribute('aria-busy')).toBe('false'))
    fireEvent.click(screen.getByRole('button', { name: 'Undo: Which plan?' }))
    await waitFor(() => expect(h.reopen).toHaveBeenCalledWith({ questionId: 'q1' }))
  })

  it('keeps what is written and chosen while the person looks at the task, and gives an answer back to change', async () => {
    const first = render(card())
    fireEvent.click(screen.getByRole('radio', { name: 'Keep it' }))
    fireEvent.change(screen.getByLabelText('Add a note, if you like'), { target: { value: 'until June' } })
    first.unmount()
    const { rerender } = render(card())
    const note = () => (screen.getByLabelText('Add a note, if you like') as HTMLTextAreaElement).value
    expect(note()).toBe('until June')
    h.answer.mockResolvedValue({ ...question, state: 'ANSWERED' })
    fireEvent.click(send())
    await waitFor(() => expect(changed).toHaveBeenCalled())
    h.reopen.mockResolvedValue(question)
    rerender(card({ state: 'ANSWERED', mayUndo: true, answer: { optionIds: ['1'], options: ['Keep it'], text: 'until June' } }))
    expect(screen.queryByText(/not sent/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2))
    rerender(card())
    expect(note()).toBe('until June')
    expect((screen.getByRole('radio', { name: 'Keep it' }) as HTMLInputElement).checked).toBe(true)
  })

  it('says how much too long an answer is, and sends none of it', () => {
    render(card())
    fireEvent.change(screen.getByLabelText('Or answer in your own words'), { target: { value: 'x'.repeat(4_012) } })
    expect(screen.getByText('That is 12 characters too long. There is room for 4,000.')).toBeTruthy()
    expect(send().disabled).toBe(true)
  })

  it('only tells while its project is closed', () => {
    render(card({ closed: true }))
    expect(screen.getByText(/Shop is closed/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('only tells anyone but the person it is for', () => {
    render(card({ forMe: false }))
    expect(screen.getByText('Waiting for avery.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })
})
