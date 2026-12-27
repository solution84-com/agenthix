// @vitest-environment jsdom
/** The Events page: what each line offers and to whom, adding, correcting, and taking the words out of one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { EventView } from '../store'

const h = vi.hoisted(() => ({ data: undefined as unknown, asked: [] as unknown[], add: vi.fn(), remove: vi.fn(), refetch: vi.fn() }))
vi.mock('../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getProjectEvents: 'events', getEventDeciders: 'deciders', addProjectEvent: h.add, removeEventText: h.remove,
  useQuery: (op: string, args: unknown) => {
    if (op === 'events') h.asked.push(args)
    return { data: op === 'events' ? h.data : [{ userId: 'u1', username: 'Avery' }, { userId: 'u2', username: 'Blake' }], error: null, refetch: h.refetch, dataUpdatedAt: Date.now() }
  },
}))

import { EventsTool } from '../components/EventsTool'

const event = (over: Partial<EventView> = {}): EventView => ({
  id: 'e1', kind: 'DECISION', at: new Date().toISOString(), title: 'Macs first', reason: 'Most of us use one', link: 'https://example.com/chat', by: 'Claude Code',
  decidedBy: 'Avery', bySelf: false, people: [], agents: [], from: null, to: null, tookOver: false, open: null, replaces: null, replacedBy: null, blanked: null, correctable: true, ...over,
})
const show = (events: EventView[], over: object = {}) => {
  h.data = { events, more: false, mayAdd: true, mayRemoveText: false, ...over }
  return render(<MemoryRouter><EventsTool projectId="p1" projectName="Launch" /></MemoryRouter>)
}
const field = (name: string | RegExp) => screen.getByLabelText(name) as HTMLInputElement

beforeEach(() => { h.asked = []; h.refetch.mockResolvedValue({}); Element.prototype.scrollIntoView = vi.fn() })
afterEach(async () => {
  const cancel = screen.queryByRole('button', { name: 'Cancel' })
  if (cancel) fireEvent.click(cancel)
  cleanup(); vi.resetAllMocks()
})

describe('the Events page @SC-2665', () => {
  it('says who decided, opens where, and offers Correct this but no one the removal of text who is no admin', () => {
    show([event()])
    expect(screen.getByText('decided, recorded by Claude Code', { exact: false })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open where this was decided: Macs first' }).getAttribute('href')).toBe('https://example.com/chat')
    expect(screen.getByRole('button', { name: 'Correct this: Macs first' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Remove the text/ })).toBeNull()
  })

  it('offers nothing to change in a closed project', () => {
    show([event()], { mayAdd: false })
    expect(screen.queryByRole('button', { name: 'Add an event' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Correct this/ })).toBeNull()
  })

  it('adds a decision, asking first for what is missing, and keeps what is written when closed', async () => {
    show([])
    fireEvent.click(screen.getByRole('button', { name: 'Add an event' }))
    fireEvent.change(field('What was decided'), { target: { value: 'Macs first' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(screen.getByText('Say why it was decided.')).toBeTruthy()
    expect(document.activeElement).toBe(field('Why'))
    expect(h.add).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Add an event' }))
    expect(field('What was decided').value).toBe('Macs first')
    fireEvent.change(field('Why'), { target: { value: 'Most use one' } })
    fireEvent.change(field('Who decided'), { target: { value: 'u2' } })
    h.add.mockResolvedValue(event())
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(h.add).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', kind: 'DECISION', title: 'Macs first', reason: 'Most use one', decidedById: 'u2' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('The event was added.')).toBeTruthy()
  })

  it('sends the same event again when its answer was lost', async () => {
    show([])
    fireEvent.click(screen.getByRole('button', { name: 'Add an event' }))
    fireEvent.change(field('What it is'), { target: { value: 'RELEASE' } })
    fireEvent.change(field('What happened'), { target: { value: '0.3 is out' } })
    h.add.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue(event({ kind: 'RELEASE' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Try again' })) })
    await waitFor(() => expect(h.add).toHaveBeenCalledTimes(2))
    expect(h.add.mock.calls[1]![0]).toEqual(h.add.mock.calls[0]![0])
  })

  it('starts a correction from what the event says, still decided by whoever it was', async () => {
    show([event()])
    fireEvent.click(screen.getByRole('button', { name: 'Correct this: Macs first' }))
    expect(field('What was decided').value).toBe('Macs first')
    expect(within(field('Who decided')).getByRole('option', { name: 'As before: Avery' })).toBeTruthy()
    h.add.mockResolvedValue(event({ id: 'e2', replaces: 'e1' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add the correction' })) })
    expect(h.add).toHaveBeenCalledWith(expect.objectContaining({ replacesId: 'e1' }))
    expect(h.add.mock.calls[0]![0]).not.toHaveProperty('decidedById')
  })

  it('removes the text of one only once an admin has confirmed it', async () => {
    show([event()], { mayRemoveText: true })
    fireEvent.click(screen.getByRole('button', { name: 'Remove the text: Macs first' }))
    expect(h.remove).not.toHaveBeenCalled()
    h.remove.mockResolvedValue({ ok: true })
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove the text' })) })
    expect(h.remove).toHaveBeenCalledWith({ eventId: 'e1' })
  })

  it('says what will show here before there is anything, and that a filter found none', () => {
    show([])
    expect(screen.getByText(/show here by themselves/)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Decisions' }))
    expect(screen.getByText('No decisions yet.')).toBeTruthy()
    expect(h.asked.at(-1)).toMatchObject({ decisions: true })
  })
})
