/**
 * The reconnect hook `startSiteChannel` wires: a site that connects is sent
 * the instructions held for it (person-scoped execution spec §4), beside the
 * task sweep and never in its way.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  deps: null as null | { onSiteConnected?: (siteId: string) => void },
  deliverHeldInstructions: vi.fn(),
  reconcileSite: vi.fn(),
  reconcileDanglingSessions: vi.fn(),
}))

vi.mock('../siteChannelServer', () => ({ attachSiteChannel: (_server: unknown, deps: typeof h.deps) => { h.deps = deps } }))
vi.mock('../../heldInstructions', () => ({ deliverHeldInstructions: h.deliverHeldInstructions }))
vi.mock('../../../agents/reconcileService', () => ({ reconcileSite: h.reconcileSite }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/danglingSessionReconciler', () => ({ reconcileDanglingSessions: h.reconcileDanglingSessions }))
vi.mock('../../registrationService', () => ({ authenticateSite: vi.fn(), siteExists: vi.fn() }))
vi.mock('../siteEventHandler', () => ({ handleSiteEvent: vi.fn() }))
vi.mock('../siteStatusStore', () => ({ prismaSiteStatusStore: {}, markAllOfflineAtBoot: vi.fn() }))

import { onSiteReported, startSiteChannel } from '../index'
import * as taskRunnerFake from '../../../test/fakes/TaskRunner'

beforeEach(() => {
  vi.resetAllMocks()
  h.reconcileSite.mockResolvedValue(undefined)
  taskRunnerFake.taskRunner.drainHeldTasks.mockResolvedValue(undefined)
  h.reconcileDanglingSessions.mockResolvedValue(undefined)
  startSiteChannel({} as never)
})

describe('onSiteConnected', () => {
  it('sends the connecting site the instructions held for it', async () => {
    h.deliverHeldInstructions.mockResolvedValue(undefined)

    h.deps!.onSiteConnected!('s1')

    expect(h.deliverHeldInstructions).toHaveBeenCalledWith('s1')
  })

  it('runs the task sweep without waiting for the instructions to be answered', async () => {
    h.deliverHeldInstructions.mockReturnValue(new Promise(() => {}))

    h.deps!.onSiteConnected!('s1')
    await vi.waitFor(() => expect(h.reconcileDanglingSessions).toHaveBeenCalledWith('s1'))

    expect(h.reconcileSite).toHaveBeenCalled()
    expect(taskRunnerFake.taskRunner.drainHeldTasks).toHaveBeenCalledWith('s1')
  })
})

describe('onSiteReported', () => {
  it('starts the held tasks once what became of their last runs is known, and one sweep at a time', async () => {
    const order: string[] = []
    let first!: () => void
    h.reconcileSite.mockImplementationOnce(() => new Promise<void>(r => { first = () => { order.push('connected'); r() } }))
      .mockImplementation(async () => { order.push('reconciled') })
    taskRunnerFake.taskRunner.drainHeldTasks.mockImplementation(async () => { order.push('drained') })
    taskRunnerFake.taskRunner.hasHeldTasks.mockResolvedValue(true)

    h.deps!.onSiteConnected!('s1')
    const reported = onSiteReported('s1', false)
    await vi.waitFor(() => expect(first).toBeDefined())
    expect(order).toEqual([])
    first()
    await reported

    expect(order).toEqual(['connected', 'drained', 'reconciled', 'drained'])
    expect(h.deliverHeldInstructions).toHaveBeenCalledTimes(1)
  })

  it('asks the site nothing when no task waits, and sends what it is owed when a machine of it is back', async () => {
    taskRunnerFake.taskRunner.hasHeldTasks.mockResolvedValue(false)
    await onSiteReported('s1', true)
    expect(h.reconcileSite).not.toHaveBeenCalled()
    expect(h.deliverHeldInstructions).toHaveBeenCalledWith('s1')
  })
})
