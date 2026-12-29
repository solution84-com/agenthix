import { describe, expect, it } from 'vitest'
import { fakeMachine } from '../../__tests__/fakeMachine'
import { recordCluster } from '../../state/installation'
import { movedSince, refuseWhereMoved, settledHomes } from '../sameHomes'

describe('an earlier night of a Site of several machines @SC-2676', () => {
  const several = () => {
    const m = fakeMachine()
    recordCluster(m.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20', others: [{ machine: 'agenthix-2', fingerprint: 'f'.repeat(64), membershipId: 'membership-2', address: '192.168.1.21' }] })
    return m
  }

  it('names each project that is elsewhere now, was made since on another machine, or is gone from one', () => {
    expect(movedSince({ 'agenthix-2': ['same', 'moved', 'gone', 'toFirst'] }, { 'agenthix-2': ['same'], 'agenthix-3': ['moved', 'made'] })).toEqual(['gone', 'made', 'moved', 'toFirst'])
    expect(movedSince({ 'agenthix-2': ['b', 'a'] }, { 'agenthix-2': ['a', 'b'], 'agenthix-3': [] })).toEqual([])
  })

  it('is restored when every project is where it was, and refused otherwise with their ids', async () => {
    const m = several()
    const homes = { 'agenthix-2': ['p1'] }
    expect(await refuseWhereMoved(m.ctx, homes, homes)).toEqual(homes)
    await expect(refuseWhereMoved(m.ctx, {}, homes)).rejects.toMatchObject({ code: 'conflict', projects: ['p1'], message: expect.stringContaining('p1') })
    m.cleanup()
  })

  it('has a project on its way where it still is, and one that is listed twice nowhere for certain', () => {
    const machines = { 'agenthix-2': ['p1'], 'agenthix-3': ['p1', 'p2'] }
    const moving = { project: 'p1', from: 'agenthix-2', to: 'agenthix-3' }
    expect(settledHomes({ machines, moving })).toEqual({ 'agenthix-2': ['p1'], 'agenthix-3': ['p2'] })
    expect(settledHomes({ machines: { 'agenthix-3': ['p1'] }, moving, left: { 'agenthix-2': ['p1'] } })).toEqual({ 'agenthix-3': ['p1'] })
    expect(settledHomes({ machines: { 'agenthix-3': ['p1'] }, moving: { ...moving, from: 'agenthix-1' } })).toEqual({ 'agenthix-3': [] })
    expect(movedSince(machines, machines)).toEqual(['p1'])
  })

  it('is refused when either list is not known', async () => {
    const m = several()
    await expect(refuseWhereMoved(m.ctx, undefined, {})).rejects.toThrow(/doesn't say which/)
    await expect(refuseWhereMoved(m.ctx, null, {})).rejects.toThrow(/doesn't say which/)
    await expect(refuseWhereMoved(m.ctx, {}, null)).rejects.toThrow(/can't be told now/)
    m.cleanup()
  })

  it('is refused also once the Site has one machine again, to which the projects have moved', async () => {
    const alone = fakeMachine()
    expect(await refuseWhereMoved(alone.ctx, undefined)).toEqual({})
    expect(await refuseWhereMoved(alone.ctx, {})).toEqual({})
    await expect(refuseWhereMoved(alone.ctx, { 'agenthix-2': ['p1'] })).rejects.toMatchObject({ code: 'conflict', projects: ['p1'] })
    await expect(refuseWhereMoved(alone.ctx, null)).rejects.toThrow(/doesn't say which/)
    alone.cleanup()
  })
})
