// @vitest-environment jsdom
/** The routine that writes a status update, on its page: what it says while off, on and in trouble, and each press. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const h = vi.hoisted(() => ({ data: undefined as unknown, turnOn: vi.fn(), update: vi.fn(), run: vi.fn(), refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getStatusRoutine: 'getStatusRoutine', turnOnStatusRoutine: h.turnOn, updateRoutine: h.update, runRoutineNow: h.run,
  deleteRoutine: vi.fn(), reorderRoutines: vi.fn(), getRoutineRunFacts: vi.fn(),
  useQuery: () => ({ data: h.data, error: null, refetch: h.refetch, dataUpdatedAt: Date.now() }), useAction: (f: unknown) => f,
}))
vi.mock('../../projects/routines/useRoutineFacts', () => ({ useMe: () => ({ id: 'u1', name: 'Avery' }) }))
vi.mock('../../projects/routines/scheduleDraft', () => ({ ownTimezone: () => 'Australia/Sydney' }))

import { StatusRoutine } from '../components/StatusRoutine'

const run = (over: object = {}) => ({ id: 'x', number: 1, state: 'FINISHED', ask: null, reason: null, startedAt: new Date().toISOString(), endedAt: null, ...over })
const routine = (over: object = {}) => ({
  id: 'r1', projectId: 'p1', title: 'Status update', agent: { id: 'a1', name: 'Writer' }, cron: '0 18 * * 1-5', timezone: 'Australia/Sydney',
  scheduleWords: 'At 18:00, Monday to Friday, Sydney time', enabled: true, pausedReason: null, nextDueAt: new Date(Date.now() + 3_600_000).toISOString(),
  onBehalfOf: { userId: 'u1', username: 'Avery' }, modelChoice: null, canChange: true, lastRuns: [], ...over,
})
const show = (data: object, written = false) => {
  h.data = { routine: null, writer: null, noWriter: null, mayChange: true, ...data }
  render(<MemoryRouter><StatusRoutine projectId="p1" place={{ key: 'P' }} agentsSection="members" written={written} /></MemoryRouter>)
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

beforeEach(() => { h.turnOn.mockResolvedValue({ id: 'r1' }); h.update.mockResolvedValue({ id: 'r1' }); h.run.mockResolvedValue({ state: 'STARTING', reason: null }) })
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('before it is turned on @SC-2668', () => {
  it('says who would write it and when, and one press turns it on in the timezone here', async () => {
    show({ writer: { id: 'a1', name: 'Writer' } })
    expect(screen.getByText('No status update yet')).toBeTruthy()
    expect(screen.getByText(/Writer will write it at 18:00, Monday to Friday, Sydney time/)).toBeTruthy()
    await press('Turn on')
    expect(h.turnOn).toHaveBeenCalledWith({ projectId: 'p1', timezone: 'Australia/Sydney' })
    expect(h.refetch).toHaveBeenCalled()
  })

  it('says why it could not be turned on', async () => {
    h.turnOn.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 400, data: { message: 'No agent works here yet. Add one first.' } }))
    show({ writer: { id: 'a1', name: 'Writer' } })
    await press('Turn on')
    expect(screen.getByText('It was not turned on')).toBeTruthy()
  })

  it.each([['none', 'Add an agent'], ['readOnly', 'See the agents']])('with nobody who can write it (%s), leads to the agents', (noWriter, link) => {
    show({ noWriter })
    expect(screen.getByRole('link', { name: link }).getAttribute('href')).toBe('/projects/P?tool=members')
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull()
  })

  it('offers nothing in a closed project', () => {
    show({ writer: { id: 'a1', name: 'Writer' }, mayChange: false })
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('once it is on @SC-2668', () => {
  it('says who writes it and when next, and writes one now or turns off', async () => {
    show({ routine: routine() })
    expect(screen.getByText('The first update is on its way')).toBeTruthy()
    expect(screen.getByText(/Writer writes this page at 18:00.*Next: /)).toBeTruthy()
    await press('Write one now')
    expect(h.run).toHaveBeenCalledWith({ routineId: 'r1' })
    await press('Turn off')
    expect(h.update).toHaveBeenCalledWith({ routineId: 'r1', enabled: false })
  })

  it.each([
    ['its last run failed', { lastRuns: [run({ state: 'FAILED', reason: 'the site was not answering' })] }, /Its last run failed: the site was not answering/],
    ['its agent has gone', { agent: null }, /Its agent has gone, so choose another/],
    ['the system turned it off', { enabled: false, pausedReason: 'its person left' }, /Off: its person left/],
  ])('says when %s, and never that an update is coming', (_what, over, words) => {
    show({ routine: routine(over) })
    expect(screen.getByText('No status update yet')).toBeTruthy()
    expect(screen.getByText(words)).toBeTruthy()
  })

  it('says it is off after a failed run, and ends the reason once', () => {
    const lastRuns = [run({ state: 'FAILED', reason: 'No model provider is working.' })]
    show({ routine: routine({ lastRuns }) })
    expect(screen.getByRole('status').textContent).toMatch(/failed: No model provider is working\.$/)
    cleanup()
    show({ routine: routine({ enabled: false, lastRuns }) })
    expect(screen.getByRole('status').textContent).toMatch(/^Off\. When it is on, Writer writes/)
  })

  it('offers Try again when Turn off gets no answer, and not when Write one now does', async () => {
    h.update.mockRejectedValueOnce(new Error('Failed to fetch'))
    show({ routine: routine() })
    await press('Turn off')
    await press('Try again')
    expect(h.update).toHaveBeenCalledTimes(2)
    h.run.mockRejectedValueOnce(new Error('Failed to fetch'))
    await press('Write one now')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('is one line under a page that is written', () => {
    show({ routine: routine({ lastRuns: [run({ state: 'RUNNING' })] }) }, true)
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.getByText(/It is being written now/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Write one now' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
