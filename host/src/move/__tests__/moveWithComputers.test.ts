import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HostMessage } from '@agenthix/core'
import { computersOn } from '../../lifecycle/__tests__/computersThere'
import type { Machine } from '../../cluster/machine'
import { recordCluster } from '../../state/installation'
import { readStore } from '../../scheduled/store'
import { readReceive } from '../record'
import { HQ, hqMachines, SITE, type HqTwo } from './hqMachines'
import { siteAnswersHq, twoMachines, until, type Two } from './twoMachines'

const reports = (told: HostMessage[]) => told.flatMap(m => (m.kind === 'move' ? [m.report] : []))
const reasonOf = (told: HostMessage[]) => reports(told).at(-1)?.reason ?? ''

describe('a site with a Computer moves @SC-858', () => {
  let two: Two
  beforeEach(async () => { two = await twoMachines() })
  afterEach(() => two.cleanup())

  it('is refused, with nothing scheduled and the site running', async () => {
    computersOn(two.old.ctx, [{ id: 'c1', project: 'Shop' }])
    await two.arm()
    const r = await two.sendNow()
    expect(r).toMatchObject({ ok: false, refusal: { code: 'conflict' } })
    expect(r.ok ? '' : r.refusal.message).toMatch(/^The site office-server was not moved: a Computer runs there, for the project Shop, and what it has not saved would be lost\. To save it, release it in HQ first/)
    expect(readStore(two.old.ctx.state).entries).toEqual([])
    expect(two.old.up.has(SITE)).toBe(true)
  })

  it('is refused before it stops, when the new machine still has what another site put on it', async () => {
    recordCluster(two.fresh.ctx.state, { machine: 'agenthix-2', address: '192.168.1.21', joined: { server: '192.168.1.20', machines: ['192.168.1.20', '192.168.1.21'], root: '/x', membershipId: 'member-2' } })
    two.fresh.ctx.machineItself = { script: async () => '' } as unknown as Machine
    const r = await two.arm()
    expect(r.ok ? '' : r.refusal.message).toMatch(/^new-server still has what an earlier Site put on it/)
    expect(readReceive(two.fresh.ctx.state)).toBeNull()
  })

  it('moves once a person chose to lose it, and ends it only as the copy here is removed', async () => {
    const all = computersOn(two.old.ctx, [{ id: 'c1', project: 'Shop' }])
    siteAnswersHq(two.fresh, true)
    await two.arm()
    expect(await two.as(two.old, { ...await two.moveRequest('send'), loseComputers: ['c1'] })).toMatchObject({ ok: true })
    await two.run()
    expect(reports(two.told.old).map(r => r.state)).toEqual(['started', 'transferring', 'committed'])
    expect(all.deleted).toEqual([])
    expect(await two.as(two.old, { op: 'remove', target: 'site' })).toMatchObject({ ok: true })
    expect(all.deleted).toEqual(['agenthix-computer-c1'])
  })

  it('puts the site back when one started before it had stopped, and says so', async () => {
    const all = computersOn(two.old.ctx, [])
    const stop = two.old.ctx.docker.composeStop.bind(two.old.ctx.docker)
    two.old.ctx.docker.composeStop = async (project, file) => {
      all.there = [{ id: 'c2', project: 'Shop' }]
      return stop(project, file)
    }
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: true })
    await two.run()
    await until(() => reports(two.told.old).at(-1)?.state === 'rolledBack')
    expect(reasonOf(two.told.old)).toContain('was not moved: a Computer runs there, for the project Shop')
    expect(two.old.up.has(SITE)).toBe(true)
  })
})

describe('HQ with a Computer on its own site moves @SC-859', () => {
  let two: HqTwo
  beforeEach(async () => { two = await hqMachines() })
  afterEach(() => two.cleanup())

  it('is refused while it runs, and puts all back when one started before the site had stopped', async () => {
    const all = computersOn(two.old.ctx, [{ id: 'c1', project: 'Shop' }])
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: false, refusal: { code: 'conflict', message: expect.stringMatching(/^HQ was not moved: a Computer runs there/) } })
    all.there = []
    const stop = two.old.ctx.docker.composeStop.bind(two.old.ctx.docker)
    two.old.ctx.docker.composeStop = async (project, file) => {
      if (project === SITE) all.there = [{ id: 'c2', project: 'Shop' }]
      return stop(project, file)
    }
    expect(await two.sendNow()).toMatchObject({ ok: true })
    await two.run()
    expect(reasonOf(two.told.old)).toContain('HQ was not moved: a Computer runs there')
    for (const p of [HQ, SITE]) expect(two.old.up.has(p), p).toBe(true)
  })
})
