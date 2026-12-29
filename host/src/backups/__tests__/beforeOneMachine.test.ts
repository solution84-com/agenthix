import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const take = vi.hoisted(() => vi.fn())
vi.mock('../take', async original => ({ ...await original<object>(), exclusiveWhenFree: (_: unknown, __: string, work: () => Promise<unknown>) => work(), takeBackup: take }))
import type { Context } from '../../service/context'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { backedUpFirst } from '../beforeOneMachine'
import { newestOf } from '../hourly/known'
import { readHourly } from '../hourly/record'
import { installationOf, recordCluster } from '../../state/installation'
import { fakeSite, HOMES, hours, ROOT } from '../hourly/__tests__/site'
import { hourlyTick } from '../hourly/schedule'

let alone: FakeMachine
let ctx: Context
beforeEach(() => { alone = fakeMachine(); ctx = alone.ctx; take.mockReset() })
afterEach(() => alone.cleanup())
const settled = () => new Promise(r => setTimeout(r, 0))

it('takes one backup for a press, however often it is asked, and another for the next', async () => {
  let end = () => {}
  take.mockImplementation(() => new Promise<void>(r => { end = r }))
  expect(await backedUpFirst(ctx, 'm 1', 'agenthix-2')).toBe(false)
  expect(await backedUpFirst(ctx, 'm 1', 'agenthix-2')).toBe(false)
  end()
  await settled()
  expect(await backedUpFirst(ctx, 'm 1', 'agenthix-2')).toBe(true)
  expect(take).toHaveBeenCalledTimes(1)
  expect(await backedUpFirst(ctx, 'm 2', 'agenthix-2')).toBe(false)
  expect(take).toHaveBeenCalledTimes(2)
})

it('says why there is none, and tries again when asked again', async () => {
  take.mockRejectedValue(new Error('No space left'))
  await backedUpFirst(ctx, 'm 1', 'agenthix-2')
  await settled()
  await expect(backedUpFirst(ctx, 'm 1', 'agenthix-2')).rejects.toThrow('The Site could not be backed up before it goes: No space left. It stays in the Site.')
  expect(await backedUpFirst(ctx, 'm 1', 'agenthix-2')).toBe(false)
})

it("takes the first machine's hourly backup when others stay, and keeps it on one of those @SC-2624", async () => {
  const site = fakeSite()
  site.nodes['agenthix-2'] = { cordoned: true, free: 90 }
  await backedUpFirst(site.ctx, 'm 1', 'agenthix-2')
  await vi.waitFor(async () => expect(await backedUpFirst(site.ctx, 'm 1', 'agenthix-2')).toBe(true))
  expect(take).not.toHaveBeenCalled()
  expect(readHourly(site.ctx)).toMatchObject({ projects: {}, site: { backups: [{ machine: 'agenthix-1', keptOn: 'agenthix-3' }] } })
  site.nodes['agenthix-3'] = { ready: false }
  site.clock.now = new Date(site.clock.now.getTime() + 60_000)
  await backedUpFirst(site.ctx, 'm 2', 'agenthix-2')
  await vi.waitFor(() => expect(backedUpFirst(site.ctx, 'm 2', 'agenthix-2')).rejects.toThrow('It stays in the Site.'))
  site.cleanup()
})

it('keeps the machine while a project that came from it has no backup but the one beside its files @SC-2624', async () => {
  const site = fakeSite()
  site.homes = { 'agenthix-2': ['p2'] }
  site.backups.repositories.holds.set(`${HOMES}/agenthix-2`, ['p2'])
  site.backups.repositories.holds.set(ROOT, ['p1'])
  await hourlyTick(site.ctx)
  expect(readHourly(site.ctx).projects.p2!.backups).toMatchObject([{ machine: 'agenthix-2', keptOn: 'agenthix-1' }])
  // It moves to the first machine, where one of its files can't be read. One that was always there holds nothing up.
  site.homes = {}
  site.backups.repositories.holds.set(ROOT, ['p1', 'p2', 'p3'])
  site.backups.repositories.someUnread = ['/files/projects/p2/a', '/files/projects/p3/a']
  hours(site, 1)
  await backedUpFirst(site.ctx, 'm 1', 'agenthix-2')
  await vi.waitFor(() => expect(backedUpFirst(site.ctx, 'm 1', 'agenthix-2')).rejects.toThrow('a project that was on it has its only backup beside its files'))
  site.backups.repositories.someUnread = ['/files/projects/p3/a']
  await backedUpFirst(site.ctx, 'm 2', 'agenthix-2')
  await vi.waitFor(async () => expect(await backedUpFirst(site.ctx, 'm 2', 'agenthix-2')).toBe(true))
  site.cleanup()
})

it('counts no backup that has left with the machine that kept it, in whatever order two of them go @SC-2624', async () => {
  const [TWO, THREE] = ['agenthix-2', 'agenthix-3']
  // Each letter is one look at the machine that is to go. At the end each is asked for alone.
  for (const order of ['2323', '2233', '3322', '23232', '32323', '23322', '32233']) {
    const site = fakeSite()
    take.mockReset()
    const left: string[] = []
    for (const at of [...order, ...'222222', ...'333333']) {
      const node = at === '2' ? TWO : THREE
      if (left.includes(node)) continue
      const go = await backedUpFirst(site.ctx, `m ${at}`, node)
      await new Promise(r => setTimeout(r, 20))
      if (!go) continue
      left.push(node)
      const { cluster } = installationOf(site.ctx.state)
      const others = cluster!.others!.filter(o => o.machine !== node)
      recordCluster(site.ctx.state, { ...cluster!, others })
      const own = take.mock.calls.length > 0
      expect(own || others.some(o => o.machine === newestOf(readHourly(site.ctx).site)?.keptOn), `${order}: ${left.join()} left`).toBe(true)
    }
    expect(left).toHaveLength(2)
    expect(take).toHaveBeenCalled()
    site.cleanup()
  }
})
