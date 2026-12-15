// @vitest-environment jsdom
/** A milestone's page (roadmap.md RD10, RD11; records.md RM13; access.md A14, A16), and its Activity in words. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { MilestoneActivityRow } from '../../milestoneActivityRead'
import type { MilestonePage as Milestone } from '../../milestoneReads'
import { BAKERY, card, VANS } from '../../__tests__/roadmapFixtures'

const ops = vi.hoisted(() => {
  const fn = () => vi.fn((_args?: unknown): Promise<unknown> => Promise.resolve({}))
  return { role: 'PLANNER', activity: undefined as unknown, earlier: fn(), update: fn(), release: fn(), reopen: fn(), remove: fn(), takeOff: fn() }
})
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (q: string) => ({ data: q === 'getProjects' ? [{ ...BAKERY, isMember: true, myRole: ops.role }] : ops.activity, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  getProjects: 'getProjects', getSubtasksOutOfSight: 'getSubtasksOutOfSight', takeOffSubtask: vi.fn(), getMilestoneActivity: ops.earlier, getMilestoneOutOfSight: 'getMilestoneOutOfSight',
  updateMilestone: ops.update, releaseMilestone: ops.release, reopenMilestone: ops.reopen, deleteMilestone: ops.remove, takeOffMilestone: ops.takeOff,
}))
// The shared library's icons come with its own copy of React; here they take hq's.
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.mock('../../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import { milestoneActivityLines } from '../../milestoneActivityWords'
import { deleteWords, MilestonePage, releaseWords } from '../item/MilestonePage'

const milestone = (over: Partial<Milestone> = {}): Milestone => ({
  id: 'm1', key: 'BAKE-101', number: 101, name: 'Second shop opens', description: 'The doors open.', date: new Date('2031-05-04'), releasedAt: null, createdAt: new Date('2031-01-01'),
  project: BAKERY, releasedBy: null, progress: { done: 1, total: 3 }, unseen: 0, mayPlan: true, tasks: [{ ...card(4), mayTakeOff: true }, { ...card(5), mayTakeOff: false }], ...over,
})
const row = (over: Partial<MilestoneActivityRow>): MilestoneActivityRow => ({ id: 'a1', kind: 'CREATED', by: 'person', name: 'Ines', task: null, tasks: 0, detail: {}, createdAt: new Date(), ...over })
const deleted = vi.fn()
const show = (over: Partial<Milestone> = {}) => render(<MemoryRouter><MilestonePage milestone={milestone(over)} refreshMs={1000} onDeleted={deleted} /></MemoryRouter>)
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const choose = (name: string) => act(async () => { fireEvent.click(screen.getByRole('menuitem', { name })) })
const inDialog = (name: string) => within(screen.getByRole('dialog', { name }))

beforeEach(() => { ops.activity = { rows: [row({})], more: false }; deleted.mockReset(); for (const f of [ops.earlier, ops.update, ops.release, ops.reopen, ops.remove, ops.takeOff]) f.mockReset().mockResolvedValue({}) })
afterEach(cleanup)

describe('for who plans its project', () => {
  it('changes its name and its date in place, and takes its date off', async () => {
    show()
    await press('Name: Second shop opens. Edit')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Third shop opens' } })
    await press('Save')
    expect(ops.update).toHaveBeenLastCalledWith({ milestoneId: 'm1', name: 'Third shop opens' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } }) })
    expect(ops.update).toHaveBeenLastCalledWith({ milestoneId: 'm1', date: null })
  })
  it('asks before it releases, and says what stays', async () => {
    show()
    await press('Release')
    expect(ops.release).not.toHaveBeenCalled()
    const dialog = inDialog('Release Second shop opens?')
    expect(dialog.getByText('1 of 3 tasks are done. They stay as they are.')).toBeTruthy()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Release' })) })
    expect(ops.release).toHaveBeenCalledWith({ milestoneId: 'm1' })
  })
  it('takes off a task put on it, and not one that takes it from what it is under', async () => {
    show()
    expect(screen.queryByRole('button', { name: 'BAKE-5: more' })).toBeNull()
    await press('BAKE-4: more')
    await choose('Remove from BAKE-101')
    expect(ops.takeOff).toHaveBeenCalledWith({ milestoneId: 'm1', taskId: 't4' })
  })
  it('asks first where they couldn’t put it back', async () => {
    show({ tasks: [{ ...card(4, { mayPlan: false, project: VANS }), mayTakeOff: true }] })
    await press('BAKE-4: more')
    await choose('Remove from BAKE-101')
    expect(ops.takeOff).not.toHaveBeenCalled()
    const dialog = inDialog('Remove BAKE-4 from Second shop opens?')
    expect(dialog.getByText(/It stays as it is in Delivery vans/)).toBeTruthy()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Remove' })) })
    expect(ops.takeOff).toHaveBeenCalledWith({ milestoneId: 'm1', taskId: 't4' })
  })
  it('says how many are in it before it is deleted, then leaves', async () => {
    show()
    await press('More actions')
    await choose('Delete…')
    const dialog = inDialog('Delete Second shop opens?')
    expect(dialog.getByText(/3 tasks are in it\. They stay in their projects/)).toBeTruthy()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Delete milestone' })) })
    expect(ops.remove).toHaveBeenCalledWith({ milestoneId: 'm1' })
    expect(deleted).toHaveBeenCalled()
  })
  it('stays, saying why, when a change is refused', async () => {
    ops.remove.mockRejectedValueOnce(Object.assign(new Error('Second shop opens has been released.'), { statusCode: 409 }))
    show()
    await press('More actions')
    await choose('Delete…')
    await act(async () => { fireEvent.click(inDialog('Delete Second shop opens?').getByRole('button', { name: 'Delete milestone' })) })
    expect(screen.getByText(/has been released/)).toBeTruthy()
    expect(deleted).not.toHaveBeenCalled()
  })
})

describe('once released', () => {
  const released = { releasedAt: new Date('2031-05-05T12:00:00Z'), releasedBy: { userId: 'u1', name: 'Ines' }, tasks: [{ ...card(4), mayTakeOff: false }] }
  it('is read-only, says who released it, and may be reopened', async () => {
    show(released)
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull()
    expect((screen.getByLabelText('Date') as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('5 May 2031 by Ines')).toBeTruthy()
    await press('Reopen')
    expect(ops.reopen).toHaveBeenCalledWith({ milestoneId: 'm1' })
  })
  it('refuses Delete with why', async () => {
    show(released)
    await press('More actions')
    await choose('Delete…')
    expect(screen.queryByRole('dialog', { name: /^Delete/ })).toBeNull()
    expect(screen.getAllByText('It has been released. Reopen it first.').length).toBeGreaterThan(0)
  })
})

describe('for who only sees it', () => {
  beforeEach(() => { ops.role = 'VIEWER' })
  afterEach(() => { ops.role = 'PLANNER' })
  it('has Copy link and nothing to change, and the date says who may', async () => {
    show({ mayPlan: false, tasks: [{ ...card(4), mayTakeOff: false }] })
    for (const name of ['Release', 'Reopen', /Edit/]) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByLabelText('Date').title).toBe('Planners and members change it')
    await press('More actions')
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Copy link'])
  })
  it('says what is in it and out of sight', () => {
    show({ mayPlan: false, tasks: [], unseen: 3 })
    expect(screen.getByRole('button', { name: "3 in projects you can't see" })).toBeTruthy()
    expect(screen.getByText("Everything in it is in projects you can't see.")).toBeTruthy()
  })
})

describe('the words', () => {
  it('count one as one', () => {
    expect(releaseWords({ done: 1, total: 1 })).toBe('1 of 1 task is done. It stays as it is.')
    expect(releaseWords({ done: 0, total: 0 })).toBe('Nothing is in it.')
    expect(deleteWords(0)).toBe("Nothing is in it. This can't be undone.")
  })
  it('say what happened, by whom, and name nothing out of sight', () => {
    const said = (over: Partial<MilestoneActivityRow>) => milestoneActivityLines([row(over)])[0]!.text
    expect(said({})).toBe('Ines created it')
    expect(said({ kind: 'EDITED', detail: { fields: ['name'], name: { from: 'A', to: 'B' } } })).toBe('Ines renamed it from “A” to “B”')
    expect(said({ kind: 'EDITED', detail: { fields: ['date'], date: { from: null, to: '2031-05-04' } } })).toBe('Ines set its date to 4 May 2031')
    expect(said({ kind: 'EDITED', detail: { fields: ['date'], date: { from: '2031-05-04', to: '2031-06-01' } } })).toBe('Ines moved its date from 4 May 2031 to 1 Jun 2031')
    expect(said({ kind: 'EDITED', detail: { fields: ['date'], date: { from: '2031-05-04', to: null } } })).toBe('Ines took off its date, 4 May 2031')
    expect(said({ kind: 'EDITED', detail: { fields: ['date', 'description'], date: { from: null, to: '2031-05-04' } } })).toBe('Ines changed its date and its description')
    expect(said({ kind: 'TASK_ADDED', tasks: 1, task: { id: 't4', key: 'BAKE-4', title: 'New oven' }, name: 'You' })).toBe('You added BAKE-4 New oven')
    expect(said({ kind: 'TASK_TAKEN_OFF', tasks: 4 })).toBe("Ines removed 4 tasks you can't see")
    expect(said({ kind: 'TASK_ADDED', tasks: 1, by: 'agent', name: null })).toBe("An agent added a task you can't see")
    expect(said({ kind: 'RELEASED', by: 'hq', name: null })).toBe('HQ released it')
  })
})

describe('earlier activity', () => {
  it('is read from the last line shown, under what is there', async () => {
    ops.activity = { rows: [row({ id: 'a9', kind: 'RELEASED' })], more: true }
    ops.earlier.mockResolvedValue({ rows: [row({ id: 'a1' })], more: false })
    show()
    await press('Show earlier activity')
    expect(ops.earlier).toHaveBeenCalledWith({ milestoneId: 'm1', before: 'a9' })
    expect(screen.getAllByTestId('activity-line').map(l => l.textContent)).toEqual([expect.stringContaining('Ines released it'), expect.stringContaining('Ines created it')])
    expect(screen.queryByRole('button', { name: 'Show earlier activity' })).toBeNull()
  })
})
