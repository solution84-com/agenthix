import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clusterOperation } from '../../../cluster/joining'
import { lostProjects, restoreLost, restoringNow } from '../lost'
import { newestOf } from '../known'
import { readHourly } from '../record'
import { hourlyTick, SOON } from '../schedule'
import { fakeSite, HOMES, hours, ROOT, type FakeSite } from './site'

const taken: unknown[] = []
let refuses: string | null = null
vi.mock('../../../status/siteControl', async original => ({
  ...(await original<object>()), siteContainerOf: () => 'agenthix-site',
  giveUpHome: async (_d: unknown, _c: string, its: unknown) => { taken.push(its) },
  takeRestoredHome: (_d: unknown, _c: string, its: unknown) => (refuses ? Promise.reject(new Error(refuses)) : Promise.resolve(void taken.push(its))),
}))

let site: FakeSite
beforeEach(async () => {
  site = fakeSite()
  taken.length = 0
  refuses = null
  site.homes = { 'agenthix-2': ['p1', 'p2', 'p3'] }
  site.backups.repositories.holds.set(`${HOMES}/agenthix-2`, ['p1', 'p2'])
  await hourlyTick(site.ctx)
})
afterEach(() => { site.cleanup() })
const lose = () => { site.nodes['agenthix-2'] = { ready: false } }
const ended = () => vi.waitFor(() => { expect(restoringNow(site.ctx)).toBe(false) })

describe("a lost machine's projects @SC-2630", () => {
  it('are listed with the last backup of each, and where they would go', async () => {
    const at = site.clock.now.toISOString()
    site.nodes['agenthix-3'] = { free: 80 }
    lose()
    expect(await lostProjects(site.ctx, 'agenthix-2')).toEqual({
      answers: false, since: '2026-12-24T02:42:00Z', to: 'agenthix-3',
      projects: [{ id: 'p1', backupAt: at, restoring: false }, { id: 'p2', backupAt: at, restoring: false }, { id: 'p3', backupAt: null, restoring: false }],
    })
  })

  it("are put together where nothing reads them, on the machine with the most free disk, and given to the Site", async () => {
    site.nodes['agenthix-3'] = { free: 80 }
    lose()
    await clusterOperation(site.ctx, { op: 'cluster.restore', membershipId: 'member-agenthix-2', projects: ['p1', 'p3'] })
    await ended()
    expect(site.backups.repositories.restored).toEqual([
      { snapshot: expect.any(String), include: ['/projects/p1', '/homes/projects/p1', '/homes/users/*/p1'], into: `${HOMES}/agenthix-3/run/arriving/p1` },
    ])
    expect(taken).toEqual([{ projectId: 'p1', from: 'agenthix-2', to: 'agenthix-3', folders: ['projects/p1', 'homes/projects/p1'] }])
  })

  it("come from a push's own backup when that is the later one", async () => {
    site.clock.now = new Date(site.clock.now.getTime() + 60_000)
    site.soon[`${HOMES}/agenthix-2/${SOON}`] = ['p1']
    await hourlyTick(site.ctx)
    lose()
    const newest = newestOf(readHourly(site.ctx).projects['p1'])!
    expect(newest.at).toBe(site.clock.now.toISOString())
    await restoreLost(site.ctx, 'agenthix-2', ['p1'])
    await ended()
    expect(site.backups.repositories.restored).toMatchObject([{ snapshot: `${newest.snapshot}:/files`, into: `${ROOT}/run/arriving/p1` }])
  })

  it('keep the backups from before for as long as nobody removes them, and use those only where there is no other', { timeout: 60_000 }, async () => {
    const [before] = readHourly(site.ctx).projects['p1']!.backups
    lose()
    await restoreLost(site.ctx, 'agenthix-2', ['p1'])
    await ended()
    expect(readHourly(site.ctx).projects['p1']!.backups).toEqual([{ ...before, before: true }])
    site.homes = { 'agenthix-3': ['p1'] }
    site.nodes['agenthix-2'] = {}
    site.backups.repositories.holds.set(`${HOMES}/agenthix-3`, ['p1'])
    // It has a first one on its new machine at once.
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(newestOf(readHourly(site.ctx).projects['p1'])!.machine).toBe('agenthix-3')
    for (let n = 0; n < 20; n++) {
      hours(site, 24)
      await hourlyTick(site.ctx)
    }
    expect(readHourly(site.ctx).projects['p1']!.backups).toContainEqual({ ...before, before: true })
    expect(site.backups.repositories.at.get('/home/sam/.agenthix/backups/hourly/agenthix-2')!.snapshots.map(s => s.id)).toContain(before!.snapshot)
  })

  it('stay where they are when the machine answers again, or no other has the space', async () => {
    await expect(restoreLost(site.ctx, 'agenthix-2', ['p1'])).rejects.toThrow(/answering again/)
    lose()
    site.nodes['agenthix-1'] = { free: 10 }
    site.nodes['agenthix-3'] = { free: 10 }
    await expect(restoreLost(site.ctx, 'agenthix-2', ['p1'])).rejects.toThrow(/None of the Site's other machines has the space/)
    await expect(restoreLost(site.ctx, 'agenthix-2', ['p3'])).rejects.toThrow(/None of those projects has a backup/)
    expect(taken).toEqual([])
  })

  it("say why one was not restored, and the others go on", async () => {
    lose()
    refuses = 'That machine is no longer its home'
    await restoreLost(site.ctx, 'agenthix-2', ['p1', 'p2'])
    await ended()
    const { projects } = await lostProjects(site.ctx, 'agenthix-2')
    expect(projects.map(p => p.problem)).toEqual([refuses, refuses, undefined])
  })

  it('go on without their files when given up, only while the machine is silent and there is no backup @SC-2681', async () => {
    const giveUp = (project: string) => clusterOperation(site.ctx, { op: 'cluster.giveUp', membershipId: 'member-agenthix-2', project })
    await expect(giveUp('p3')).rejects.toThrow(/answering again/)
    lose()
    await expect(giveUp('p1')).rejects.toThrow(/has a backup/)
    await expect(giveUp('p9')).rejects.toThrow(/not kept on that machine/)
    expect(taken).toEqual([])
    await giveUp('p3')
    expect(taken).toEqual([{ projectId: 'p3', from: 'agenthix-2' }])
  })

  it('come from the machine they were on before while only its backup has them @SC-2681', async () => {
    const { holds } = site.backups.repositories
    // p4 is on the third machine for an hour, then moves to the second, which is lost before its own backup has it.
    holds.set(`${HOMES}/agenthix-3`, ['p4'])
    site.homes = { 'agenthix-2': ['p1', 'p2', 'p3'], 'agenthix-3': ['p4'] }
    hours(site, 1)
    await hourlyTick(site.ctx)
    const at = site.clock.now.toISOString()
    site.homes = { 'agenthix-2': ['p1', 'p2', 'p3', 'p4'] }
    lose()
    holds.set(`${HOMES}/agenthix-3`, [])
    hours(site, 1)
    await hourlyTick(site.ctx)
    // Nor is it cleared meanwhile, however long that takes.
    hours(site, 24 * 20)
    await hourlyTick(site.ctx)
    expect((await lostProjects(site.ctx, 'agenthix-2')).projects.find(p => p.id === 'p4')).toEqual({ id: 'p4', backupAt: at, from: 'agenthix-3', restoring: false })
    await restoreLost(site.ctx, 'agenthix-2', ['p4'])
    await ended()
    expect(site.backups.repositories.restored.map(r => r.include[0])).toEqual(['/projects/p4'])
    expect(taken).toHaveLength(1)
  })

  it('come from the last whole backup, not from a later one that files are missing from @SC-2681', { timeout: 60_000 }, async () => {
    const { repositories } = site.backups
    const whole = newestOf(readHourly(site.ctx).projects['p1'])!
    repositories.someUnread = ['/files/projects/p1/a']
    for (let n = 0; n < 20; n++) {
      hours(site, 24)
      await hourlyTick(site.ctx)
    }
    site.soon[`${HOMES}/agenthix-2/${SOON}`] = ['p1']
    await hourlyTick(site.ctx)
    lose()
    const { projects } = await lostProjects(site.ctx, 'agenthix-2')
    expect(projects.map(p => p.backupAt)).toEqual([whole.at, site.clock.now.toISOString(), null])
    expect(repositories.at.get('/home/sam/.agenthix/backups/hourly/agenthix-2')!.snapshots.map(s => s.id)).toContain(whole.snapshot)
  })

  it("come from the first machine's backup too, unless the lost one keeps that @SC-2681", async () => {
    const { holds } = site.backups.repositories
    holds.set(ROOT, ['p4'])
    hours(site, 1)
    await hourlyTick(site.ctx)
    const { at, keptOn } = newestOf(readHourly(site.ctx).projects['p4'])!
    const other = keptOn === 'agenthix-2' ? 'agenthix-3' : 'agenthix-2'
    for (const [machine, its] of [[keptOn, { backupAt: null, outOfReach: { at: at, on: keptOn } }], [other, { backupAt: at, from: 'agenthix-1' }]] as const) {
      site.homes = { [machine]: ['p4'] }
      site.nodes[machine] = { ready: false }
      expect((await lostProjects(site.ctx, machine)).projects).toEqual([{ id: 'p4', ...its, restoring: false }])
      site.nodes[machine] = {}
    }
  })

  it('keep the machine from being removed meanwhile', async () => {
    lose()
    await restoreLost(site.ctx, 'agenthix-2', ['p1'])
    await expect(clusterOperation(site.ctx, { op: 'cluster.remove', membershipId: 'member-agenthix-2', pressed: 1 })).rejects.toThrow(/being restored/)
    await expect(restoreLost(site.ctx, 'agenthix-2', ['p2'])).rejects.toThrow(/being restored already/)
    await ended()
  })

  it('have no later backup while the machine is silent', async () => {
    const before = (await lostProjects(site.ctx, 'agenthix-2')).projects
    lose()
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect((await lostProjects(site.ctx, 'agenthix-2')).projects).toEqual(before)
  })
})
