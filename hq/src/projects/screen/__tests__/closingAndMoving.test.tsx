// @vitest-environment jsdom
/** Close and Reopen (spaces spec S18, S19; screens N21) and Move with its preview (S20–S23; N20), as the screens draw them. */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react'

type Q = { data?: unknown; error?: unknown }
const h = vi.hoisted(() => ({
  q: {} as Record<string, Q>, args: {} as Record<string, unknown[]>,
  close: vi.fn(), reopen: vi.fn(), move: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getProjectClosing: 'getProjectClosing', closeProject: 'closeProject', reopenProject: 'reopenProject',
  getSpaces: 'getSpaces', getProjectMovePreview: 'getProjectMovePreview', moveProject: 'moveProject',
  useQuery: (op: string, args: unknown, opts?: { enabled?: boolean }) => {
    ;(h.args[op] ??= []).push({ args, enabled: opts?.enabled ?? true })
    if (opts?.enabled === false) return { data: undefined, refetch: vi.fn(), dataUpdatedAt: 0 }
    return { refetch: vi.fn(), dataUpdatedAt: 1, ...(h.q[op] ?? {}) }
  },
  useAction: (op: string) => (op === 'closeProject' ? h.close : op === 'reopenProject' ? h.reopen : h.move),
}))

import { ClosedBanner, CloseSection, closeConsequences } from '../ClosingProject'
import { MoveProjectDialog, previewLines } from '../MoveProjectDialog'

const PROJECT = { id: 'p1', name: '2027 audit' }
const OPEN_CLOSING = {
  closed: null, mayClose: true, mayReopen: false, refusal: null,
  runsThatStop: [{ kind: 'task', name: 'AUD-4 Reconcile ledgers' }, { kind: 'routine', name: 'Nightly check' }],
  tasksWithdrawn: 2, routinesThatSwitchOff: [{ id: 'r1', title: 'Nightly check' }],
}
const CLOSED_AT = new Date(2026, 10, 30, 15, 0)
const CLOSED_CLOSING = { ...OPEN_CLOSING, closed: { at: CLOSED_AT, by: { name: 'Sam' } }, mayClose: false, mayReopen: true, runsThatStop: [], tasksWithdrawn: 0, routinesThatSwitchOff: [] }

beforeEach(() => {
  h.q = {}
  h.args = {}
  h.close.mockReset().mockResolvedValue({ ok: true })
  h.reopen.mockReset().mockResolvedValue({ ok: true })
  h.move.mockReset().mockResolvedValue({ ok: true })
})
afterEach(cleanup)

describe("Close's confirm (S19) @SC-2314", () => {
  it('lists what happens, the runs that stop, the tasks taken out of line and the routines that switch off', () => {
    const lines = closeConsequences(OPEN_CLOSING as never)
    expect(lines).toContain('It becomes read-only for everyone, its admins included.')
    expect(lines).toContain('Nothing starts in it, and nothing is deleted. Reopen undoes it.')
    expect(lines).toContain('These runs stop now: AUD-4 Reconcile ledgers; Nightly check.')
    expect(lines).toContain('2 tasks waiting to start go back to Not started.')
    expect(lines.some(l => l.includes('Nightly check') && l.includes('switch off'))).toBe(true)
  })

  it('asks first, then closes; a refusal keeps the project open and says why with Try again', async () => {
    h.q.getProjectClosing = { data: OPEN_CLOSING }
    h.close.mockRejectedValueOnce(new Error('Not every run here could be confirmed stopped, so the project was not closed. Try again.'))
    render(<CloseSection project={PROJECT} isMember />)
    fireEvent.click(screen.getByRole('button', { name: 'Close project…' }))
    const dialog = screen.getByRole('dialog', { name: 'Close 2027 audit?' })
    expect(within(dialog).getByText('These runs stop now: AUD-4 Reconcile ledgers; Nightly check.')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close project' }))
    expect((await screen.findByTestId('attention-text')).textContent).toContain('could be confirmed stopped')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(h.close).toHaveBeenCalledTimes(2))
    expect(h.close).toHaveBeenLastCalledWith({ projectId: 'p1' })
  })

  it('says who closed it and offers Reopen to its admins', async () => {
    h.q.getProjectClosing = { data: CLOSED_CLOSING }
    render(<CloseSection project={PROJECT} isMember />)
    expect(screen.getByText('Closed on 30 Nov 2026 by Sam. Everything is kept and read-only.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))
    await waitFor(() => expect(h.reopen).toHaveBeenCalledWith({ projectId: 'p1' }))
  })

  it("says Your Personal project can't be closed, offering nothing", () => {
    h.q.getProjectClosing = { data: { ...OPEN_CLOSING, mayClose: false, refusal: "Your Personal project can't be closed. Nothing was changed." } }
    render(<CloseSection project={PROJECT} isMember />)
    expect(screen.getByText(/can't be closed/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Close project…' })).toBeNull()
  })
})

describe('the closed banner (N21) @SC-2316', () => {
  it('says who closed it and when, with Reopen for its admins', () => {
    h.q.getProjectClosing = { data: CLOSED_CLOSING }
    render(<ClosedBanner project={PROJECT} closedAt={CLOSED_AT} isMember />)
    const banner = screen.getByRole('status', { name: 'Closed' })
    expect(banner.textContent).toContain('Closed on 30 Nov 2026 by Sam. Everything is kept and read-only.')
    expect(within(banner).getByRole('button', { name: 'Reopen' })).toBeTruthy()
  })

  it('offers a member who is not an admin no Reopen', () => {
    h.q.getProjectClosing = { data: { ...CLOSED_CLOSING, mayReopen: false } }
    render(<ClosedBanner project={PROJECT} closedAt={CLOSED_AT} isMember />)
    expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull()
  })

  it('never asks who closed it for someone not in it (the server refuses them), still saying it is closed', () => {
    render(<ClosedBanner project={PROJECT} closedAt={CLOSED_AT} isMember={false} />)
    expect(h.args.getProjectClosing!.every(c => (c as { enabled: boolean }).enabled === false)).toBe(true)
    expect(screen.getByRole('status', { name: 'Closed' }).textContent).toContain('Closed on 30 Nov 2026. Everything is kept and read-only.')
  })

  it('draws nothing for an open project', () => {
    const { container } = render(<ClosedBanner project={PROJECT} closedAt={null} isMember />)
    expect(container.textContent).toBe('')
  })
})

const PREVIEW = {
  project: { id: 'p1', key: 'LC', name: 'Launch costing' },
  from: { id: 'fin', key: 'finance', name: 'Finance' },
  to: { id: 'shop', key: 'shop', name: 'Shop' },
  openToTheSpace: true,
  gain: { count: 3, people: null },
  lose: { count: 2, people: [{ name: 'Priya' }, { name: 'Ari' }] },
  unchanged: ['members', 'work', 'agents', 'key', 'address', 'access level', 'anything published'],
}

describe('Move to another space (S20–S23) @SC-2317', () => {
  it('names who gains and loses where the server names them, else counts them, and lists what is unchanged', () => {
    expect(previewLines(PREVIEW as never)).toEqual([
      '3 people in Shop will see its tasks and can comment.',
      '2 people in Finance will stop seeing it: Priya, Ari.',
      'Unchanged: its members, work, agents, key, address, access level, anything published.',
      'Its admins are told it moved.',
    ])
    expect(previewLines({ ...PREVIEW, openToTheSpace: false } as never)[0]).toBe('Nobody starts or stops seeing it: who sees its tasks does not depend on its space.')
  })

  it('offers the other team spaces only, previews the chosen one, and moves it', async () => {
    h.q.getSpaces = { data: [
      { id: 'me', name: 'Robin', kind: 'PERSON' }, { id: 'fin', name: 'Finance', kind: 'TEAM' }, { id: 'shop', name: 'Shop', kind: 'TEAM' },
    ] }
    h.q.getProjectMovePreview = { data: PREVIEW }
    const onClose = vi.fn()
    render(<MoveProjectDialog open onClose={onClose} project={{ id: 'p1', name: 'Launch costing' }} fromSpaceId="fin" />)
    const to = screen.getByLabelText('Move to') as HTMLSelectElement
    expect(Array.from(to.options).map(o => o.text)).toEqual(['Choose a space…', 'Shop'])
    expect((screen.getByRole('button', { name: 'Move' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(to, { target: { value: 'shop' } })
    expect(screen.getByText('3 people in Shop will see its tasks and can comment.')).toBeTruthy()
    // Bounded: the preview scrolls on a short window and Move stays in the footer under it.
    const footer = screen.getByTestId('modal-footer')
    expect(footer.contains(screen.getByRole('button', { name: 'Move to Shop' }))).toBe(true)
    expect(footer.contains(screen.getByText('3 people in Shop will see its tasks and can comment.'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Move to Shop' }))
    await waitFor(() => expect(h.move).toHaveBeenCalledWith({ projectId: 'p1', toSpaceId: 'shop' }))
    expect(onClose).toHaveBeenCalled()
  })

  it("keeps the dialog open and says the server's refusal, with Try again", async () => {
    h.q.getSpaces = { data: [{ id: 'fin', name: 'Finance', kind: 'TEAM' }, { id: 'shop', name: 'Shop', kind: 'TEAM' }] }
    h.q.getProjectMovePreview = { data: PREVIEW }
    h.move.mockRejectedValueOnce(Object.assign(new Error('Only an organisation admin moves a project between spaces. Nothing was changed.'), { statusCode: 403 }))
    const onClose = vi.fn()
    render(<MoveProjectDialog open onClose={onClose} project={{ id: 'p1', name: 'Launch costing' }} fromSpaceId="fin" />)
    fireEvent.change(screen.getByLabelText('Move to'), { target: { value: 'shop' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move to Shop' }))
    expect((await screen.findByTestId('attention-text')).textContent).toContain('Only an organisation admin moves')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Move to')).toBeTruthy()
  })

  it('says when there is no other team space to move it to', () => {
    h.q.getSpaces = { data: [{ id: 'fin', name: 'Finance', kind: 'TEAM' }] }
    render(<MoveProjectDialog open onClose={vi.fn()} project={{ id: 'p1', name: 'Launch costing' }} fromSpaceId="fin" />)
    expect(screen.getByText(/no other team space to move it to/)).toBeTruthy()
  })
})
