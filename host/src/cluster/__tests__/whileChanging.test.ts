/** The steps that change a Site's machines, while something else stops, moves or ends the Site. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClusterRequest } from '@agenthix/core'
import { exclusive } from '../../backups/take'
import { lock, unlock } from '../../lifecycle/lock'
import { check, clusterOperation } from '../joining'
import { box, boxes, clusterOf, firstBox, goesIn, identity, itsMember, letIn, type Box } from './boxes'

vi.mock('../../backups/beforeOneMachine', () => ({ backedUpFirst: async () => true }))
vi.mock('../downloads', () => ({ download: () => Promise.resolve() }))
vi.mock('../../protections/protections', () => ({ clusterRecorded: () => Promise.resolve(null), removeTable: () => Promise.resolve('removed') }))

let first: Box
let started: ReturnType<typeof vi.fn<() => Promise<void>>>
let pressed = 0
beforeEach(async () => {
  first = firstBox({ nodeAt: '192.168.1.21' })
  const next = box('192.168.1.21')
  const { invite, machines } = await letIn(first, next)
  await goesIn(first, next, invite, machines)
  started = vi.fn(() => Promise.resolve())
  first.ctx.docker.keepHomes = started
  first.ran.length = 0
})
afterEach(() => { for (const b of boxes.splice(0)) b.cleanup() })

const upgrade = () => lock(first.ctx, { why: 'upgrade', target: 'site', from: '0.2.0', to: '0.2.1' })
const welcome = () => clusterOperation(first.ctx, { op: 'cluster.welcome', ...itsMember(first) })
const admitThird = async () => {
  const third = box('192.168.1.22')
  return clusterOperation(first.ctx, { op: 'cluster.admit', peerIdentity: await identity(third), membershipId: '3f2b8a52-6a0e-4c38-9d0e-0a1b2c3d4e5f', machine: await check(third.ctx) } as ClusterRequest)
}

describe("a Site's machines while the Site is being changed @SC-2624", () => {
  it('change in nothing while an upgrade or a restore has it locked, and what is asked is still answered', async () => {
    const { id } = upgrade()
    const steps: ClusterRequest[] = [
      { op: 'cluster.welcome', ...itsMember(first) }, { op: 'cluster.keep', ...itsMember(first), pressed: ++pressed },
      { op: 'cluster.computers', node: 'agenthix-1', on: false }, { op: 'cluster.giveUp', ...itsMember(first), project: 'p1' },
    ]
    for (const step of steps) await expect(clusterOperation(first.ctx, step)).rejects.toThrow(/locked since/)
    await expect(admitThird()).rejects.toThrow(/locked since/)
    expect(first.ran).toEqual([])
    expect(await clusterOperation(first.ctx, { op: 'cluster.machines' })).toMatchObject({ others: [{ node: 'agenthix-2' }] })
    unlock(first.ctx, id)
    expect(await welcome()).toEqual({ node: 'agenthix-2' })
    expect(started).toHaveBeenCalledTimes(1)
  })

  it('start nothing of the Site once an upgrade began after the step did', async () => {
    const script = first.ctx.machineItself!.ok.bind(first.ctx.machineItself)
    let id = ''
    first.ctx.machineItself!.ok = (command, options) => {
      if (!id && command.includes('wait')) ({ id } = upgrade())
      return script(command, options)
    }
    await expect(welcome()).rejects.toThrow(/locked since/)
    expect(started).not.toHaveBeenCalled()
    unlock(first.ctx, id)
    expect(await welcome()).toEqual({ node: 'agenthix-2' })
  })

  it('wait for a change that stops the Site before they start anything, and hold up none that comes', async () => {
    let end = () => {}
    const other = exclusive(first.ctx, 'version upgrade', () => new Promise<void>((resolve) => { end = resolve }))
    first.ctx.sleep = async () => { expect(started).not.toHaveBeenCalled(); end(); await other }
    started.mockImplementation(async () => { await expect(exclusive(first.ctx, 'erase', async () => {})).rejects.toThrow(/change of the site's machines is running/) })
    await welcome()
    expect(started).toHaveBeenCalledTimes(1)
  })

  it('wait for a restore of the whole Site, which stops it', async () => {
    let end = () => {}
    const other = exclusive(first.ctx, 'restore', () => new Promise<void>((resolve) => { end = resolve }))
    first.ctx.sleep = async () => { expect(started).not.toHaveBeenCalled(); end(); await other }
    await welcome()
    expect(started).toHaveBeenCalledTimes(1)
  })

  it('do not wait for a backup, which stops nothing', async () => {
    await exclusive(first.ctx, 'backup', async () => { await welcome() })
    expect(started).toHaveBeenCalledTimes(1)
  })

  it.each(['move', 'erase'])('take in no machine during its %s', async (what) => {
    await exclusive(first.ctx, what, () => expect(admitThird()).rejects.toThrow(`A ${what} is running on this machine.`))
    expect(clusterOf(first)!.others).toHaveLength(1)
  })
})
