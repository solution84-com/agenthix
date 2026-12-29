import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installationOf, recordCluster } from '../../../state/installation'
import { exclusive, takeBackup } from '../../take'
import { failedTwice, newestOf } from '../known'
import { keepFromBefore, readHourly } from '../record'
import { HOURLY } from '../repository'
import { hourlyTick, SOON } from '../schedule'
import { keeperFor } from '../take'
import { fakeSite, HOMES, hours, ROOT, type FakeSite } from './site'

let site: FakeSite
beforeEach(() => {
  site = fakeSite()
  has('agenthix-2', 'p1', 'p2')
})
afterEach(() => { site.cleanup() })

const HERE = '/home/sam/.agenthix/backups/hourly'
const folderOf = (m: string) => (m === 'agenthix-1' ? ROOT : `${HOMES}/${m}`)
const has = (machine: string, ...ids: string[]) => {
  site.backups.repositories.holds.set(folderOf(machine), ids)
  if (machine !== 'agenthix-1') site.homes[machine] = ids
}
const repository = (folder: string) => site.backups.repositories.at.get(folder)
const its = (id: string) => readHourly(site.ctx).projects[id]
const itself = () => readHourly(site.ctx).site
const minutes = (n: number) => hours(site, n / 60)
const now = () => site.clock.now.toISOString()

describe('an hour of a Site of several machines @SC-2629', () => {
  it('backs up each project alone, with its homes, on the first machine, under a key of its machine', async () => {
    has('agenthix-3', 'p3')
    expect(await hourlyTick(site.ctx)).toBe('taken')
    const [two, three] = [repository(`${HERE}/agenthix-2`)!, repository(`${HERE}/agenthix-3`)!]
    expect(two.snapshots.map(s => [s.host, s.tags, s.paths, s.from])).toEqual(['p1', 'p2'].map(p => [
      'agenthix-2', [`project=${p}`], [`/files/projects/${p}`, `/files/homes/projects/${p}`], [`${HOMES}/agenthix-2`]]))
    expect(its('p1')).toEqual({ backups: [{ machine: 'agenthix-2', keptOn: 'agenthix-1', at: now(), snapshot: two.snapshots[0]!.id }] })
    expect(two.keys).not.toEqual(three.keys)
    expect(fs.readFileSync(site.ctx.state.path('backups', 'hourly', 'agenthix-2.key'), 'utf8')).toMatch(/^[\w-]{43}$/)
  })

  it("keeps the first machine's projects, and apart from them all that isn't a project's, on the other with the most free disk", async () => {
    has('agenthix-1', 'p9')
    site.nodes['agenthix-3'] = { free: 80 }
    await hourlyTick(site.ctx)
    expect(site.said).toEqual([])
    const folder = `${HOMES}/agenthix-3/kept-backups/agenthix-1`
    const own = repository(folder)!
    expect(own.snapshots.map(s => s.paths)).toEqual([
      ['/files/projects/p9', '/files/homes/projects/p9'], ['/hq-database'], ['/site-database'], ['/files/hq-storage', '/files/site'], ['/manifest']])
    expect(new Set(own.snapshots.slice(1).map(s => s.tags.join())).size).toBe(1)
    expect(own.keys).toEqual([`${HERE}/agenthix-1.key`])
    const asked = site.backups.repositories.asked.find(a => a.includes('/files/site'))!
    const out = asked.flatMap((a, i) => (a === '--exclude' ? [asked[i + 1]] : []))
    expect(out).toEqual([...['projects/*', 'homes/projects/*', 'run/arriving', 'run/left', 'run/move-backups', 'run-scratch', 'run-staging', 'executor', 'git-file-reads'],
      'homes/users/*/p9', 'homes/users/*/p1', 'homes/users/*/p2'].map(p => `/files/site/${p}`))
    expect(JSON.parse(own.snapshots.at(-1)!.content)).toMatchObject({ projects: [{ id: 'p9', at: now(), snapshot: own.snapshots[0]!.id }] })
    const about = fs.readFileSync(`${site.backups.onMachine(folder)}/hourly-backup.json`, 'utf8')
    expect(JSON.parse(about)).toMatchObject({ kind: 'hourly', holds: ['hq', 'site'], hqAddress: 'https://hq.acme.example' })
  })

  it('is taken once an hour, and not while another backup, a change or an upgrade that has not ended has the machine', async () => {
    await hourlyTick(site.ctx)
    expect(await hourlyTick(site.ctx)).toBeNull()
    hours(site, 1)
    await exclusive(site.ctx, 'move', async () => { expect(await hourlyTick(site.ctx)).toBeNull() })
    site.ctx.state.writeJson(['lock.json'], { id: 'x', why: 'restore', target: 'hq', at: now(), stage: 'start', backup: null, restoring: now() })
    expect(await hourlyTick(site.ctx)).toBeNull()
    fs.rmSync(site.ctx.state.path('lock.json'))
    expect(await hourlyTick(site.ctx)).toBe('taken')
  })

  it('takes many projects in few containers', async () => {
    has('agenthix-2', ...Array.from({ length: 45 }, (_, i) => `p${i}`))
    let scripts = 0
    const { restic } = site.backups
    site.ctx.backupIO.restic = (call, ...more) => { if (call.script) scripts++; return restic(call, ...more) }
    await hourlyTick(site.ctx)
    expect(scripts).toBe(Math.ceil(45 / HOURLY.atOnce))
    expect(Object.values(readHourly(site.ctx).projects).every(p => p.backups.length === 1)).toBe(true)
  })

  it('lets go of the machine between projects once a minute has passed, and goes on with the rest', async () => {
    has('agenthix-2', 'p1', 'p2', 'p3')
    site.backups.repositories.inTime = 1
    await hourlyTick(site.ctx)
    expect(['p1', 'p2', 'p3'].map(p => its(p))).toMatchObject([1, 2, 3].map(() => ({ backups: [{}] })))
    expect(Object.values(readHourly(site.ctx).projects).some(p => p.failed)).toBe(false)
    expect(readHourly(site.ctx).allAt).toHaveProperty('agenthix-2')
  })

  it('tries what failed again after ten minutes, alone, and backs up at once what has no backup', async () => {
    site.nodes['agenthix-3'] = { free: 80 }
    site.away.add(`${HOMES}/agenthix-2`)
    await hourlyTick(site.ctx)
    expect(its('p1')).toEqual({ backups: [], failed: { at: now(), since: now(), times: 1, machine: 'agenthix-2', why: 'its files cannot be reached' } })
    site.away.clear()
    expect(await hourlyTick(site.ctx)).toBeNull()
    minutes(10)
    const before = itself().backups.length
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(its('p1')).toMatchObject({ backups: [{ at: now() }] })
    expect(its('p1')!.failed).toBeUndefined()
    expect(itself().backups).toHaveLength(before)
    has('agenthix-3', 'new')
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(its('new')!.backups).toHaveLength(1)
    expect(await hourlyTick(site.ctx)).toBeNull()
  })

  it('waits for a machine that is still joining, whose files nothing can reach yet, and keeps none on it', async () => {
    site.nodes['agenthix-2']!.joining = true
    site.nodes['agenthix-3']!.joining = true
    await hourlyTick(site.ctx)
    expect(readHourly(site.ctx)).toMatchObject({ projects: {}, site: { backups: [] } })
    site.nodes['agenthix-2']!.joining = false
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(its('p1')!.backups).toHaveLength(1)
    expect(newestOf(itself())!.keptOn).toBe('agenthix-2')
  })

  it('takes none on a Site of one machine, and lets go of what it kept once it has a backup of its own since', async () => {
    await hourlyTick(site.ctx)
    recordCluster(site.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20' })
    hours(site, 1)
    expect(await hourlyTick(site.ctx)).toBeNull()
    hours(site, 24)
    await hourlyTick(site.ctx)
    expect(fs.existsSync(site.ctx.state.path('backups', 'hourly', 'agenthix-2'))).toBe(true)
    await takeBackup(site.ctx, 'nightly')
    await hourlyTick(site.ctx)
    expect(readHourly(site.ctx)).toMatchObject({ projects: {}, site: { backups: [] } })
    expect(fs.readdirSync(site.ctx.state.path('backups', 'hourly'))).toEqual(['record.json'])
  })

  it('leaves what is known of a silent machine as it was, and goes on with the others', async () => {
    has('agenthix-3', 'p3')
    await hourlyTick(site.ctx)
    const before = its('p1')
    hours(site, 1)
    site.nodes['agenthix-2'] = { ready: false }
    await hourlyTick(site.ctx)
    expect(its('p1')).toEqual(before)
    expect(its('p3')!.backups).toHaveLength(2)
  })

  it('writes nothing to a machine whose folder is not mounted, or whose disk is nearly full', async () => {
    site.nodes['agenthix-1'] = { free: 5 }
    site.away.add(`${HOMES}/agenthix-2`)
    site.away.add(`${HOMES}/agenthix-3`)
    await hourlyTick(site.ctx)
    expect(site.backups.repositories.at.size).toBe(0)
    expect(its('p1')!.failed!.why).toMatch(/less than 10% of the disk/)
    expect(itself().failed!.why).toBe('its files cannot be reached')
  })
})

describe('a backup is whole, or it failed @SC-2681', () => {
  it('names the file that could not be read, keeps the earlier backup, and keeps no other project from its own', async () => {
    await hourlyTick(site.ctx)
    const [first, since] = [its('p1')!.backups, []] as [unknown[], string[]]
    site.backups.repositories.someUnread = ['/files/projects/p1/src/a.ts']
    for (const _ of [1, 2]) {
      hours(site, 1)
      since.push(now())
      await hourlyTick(site.ctx)
    }
    expect(its('p1')).toEqual({ backups: first, failed: { at: since[1], since: since[0], times: 2, machine: 'agenthix-2', why: "this file can't be read", file: 'projects/p1/src/a.ts' } })
    expect(its('p2')!.backups).toHaveLength(3)
    expect(failedTwice(readHourly(site.ctx), null)).toEqual([{ project: 'p1', why: "this file can't be read", file: 'projects/p1/src/a.ts', since: since[0], lastGoodAt: (first[0] as { at: string }).at }])
    expect(failedTwice(readHourly(site.ctx), new Set(['p2']))).toEqual([])
  })

  it('counts no file that was deleted meanwhile', async () => {
    const { repositories } = site.backups
    repositories.someUnread = ['/files/projects/p1/a', '/files/homes/projects/p2/b']
    repositories.unreadSays = 'lstat /files/projects/p1/a: no such file or directory'
    await hourlyTick(site.ctx)
    expect([its('p1'), its('p2')]).toMatchObject([{ backups: [{}] }, { backups: [{}] }])
    // Said in other words, and not there when it is looked for again.
    repositories.unreadSays = 'read: stale NFS file handle'
    site.gone.add('projects/p1/a')
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(its('p1')!.backups).toHaveLength(2)
    expect(its('p2')).toMatchObject({ backups: [{}], failed: { times: 1 } })
  })

  it('fails when it is not said which file could not be read', async () => {
    site.backups.repositories.someUnread = true
    await hourlyTick(site.ctx)
    expect(its('p1')).toMatchObject({ backups: [], failed: { why: "some of its files can't be read" } })
    expect(itself()).toMatchObject({ backups: [], failed: { why: "some of its files can't be read" } })
  })

  it("holds for all that isn't a project's too, and what failed is not taken for a whole one", async () => {
    site.backups.repositories.someUnread = ['/files/site/users/ann/a']
    await hourlyTick(site.ctx)
    expect(itself()).toMatchObject({ backups: [], failed: { file: 'site/users/ann/a' } })
    expect(repository(`${HOMES}/agenthix-2/kept-backups/agenthix-1`)!.snapshots.map(s => s.paths[0])).not.toContain('/manifest')
    expect(its('p1')!.backups).toHaveLength(1)
  })

  it('of the first machine: one whose keeper leaves has each project on the next beside it, at once', async () => {
    has('agenthix-1', 'p8', 'p9')
    site.nodes['agenthix-3'] = { free: 20 }
    await hourlyTick(site.ctx)
    minutes(60)
    site.backups.failDump.add(site.ctx.names.siteDatabase)
    await hourlyTick(site.ctx)
    site.backups.failDump.clear()
    site.nodes['agenthix-2'] = { cordoned: true }
    minutes(11)
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(newestOf(itself())).toMatchObject({ keptOn: 'agenthix-3', at: now(), with: [expect.any(String), expect.any(String)] })
  })

  it('of the first machine: it says which project it could not have, and is taken again once that one can be', async () => {
    has('agenthix-1', 'p8', 'p9')
    site.backups.repositories.someUnread = ['/files/projects/p9/a']
    await hourlyTick(site.ctx)
    expect(newestOf(itself())).toMatchObject({ at: now(), with: [expect.any(String)], without: ['p9'] })
    minutes(11)
    site.backups.repositories.someUnread = false
    expect(await hourlyTick(site.ctx)).toBe('taken')
    // Its backup is there by now; the own one follows with the next look.
    minutes(1)
    await hourlyTick(site.ctx)
    expect(newestOf(itself())!.with).toHaveLength(2)
    expect(newestOf(itself())).not.toHaveProperty('without')
    minutes(11)
    expect(await hourlyTick(site.ctx)).toBeNull()
  })

  it('of the first machine: projects made all along keep it from none, and its databases are read once', async () => {
    has('agenthix-1', 'new0')
    const { repositories } = site.backups
    const run = repositories.run
    let n = 0
    let more = true
    repositories.run = async (call, input) => {
      const r = await run(call, input)
      if (more && (call.args.join(' ').includes('site-database') || call.args.some(a => a.startsWith('project=')))) has('agenthix-1', ...Array.from({ length: ++n + 1 }, (_, i) => `new${i}`))
      return r
    }
    await hourlyTick(site.ctx)
    expect(itself().failed).toBeUndefined()
    const [own] = itself().backups
    expect(own!.without).toContain(`new${n}`)
    expect(own!.with!.length + own!.without!.length).toBe(n + 1)
    expect(own!.with!.length).toBeGreaterThan(10)
    expect(site.backups.repositories.asked.filter(a => a.join(' ').includes('hq-database'))).toHaveLength(1)
    // What came too late for it is named, and is in the next one.
    more = false
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(itself().backups.at(-1)!.with).toHaveLength(n + 1)
    expect(itself().backups.at(-1)!.without).toBeUndefined()
  })

  it('fails when what was written is not what is read back, and no later one counts on it', async () => {
    site.backups.repositories.damages = true
    await hourlyTick(site.ctx)
    expect(its('p1')).toMatchObject({ backups: [], failed: { why: expect.stringContaining('not what is read back') } })
    expect(site.backups.repositories.asked).toContainEqual(['repair', 'index'])
  })

  it('counts none of a project whose home changed meanwhile, or can no longer be told', async () => {
    const { restic } = site.backups
    let then = () => {}
    site.ctx.backupIO.restic = async (call, ...more) => { const r = await restic(call, ...more); if (call.script) then(); return r }
    then = () => { site.homes = { 'agenthix-2': ['p2'], 'agenthix-3': ['p1'] } }
    await hourlyTick(site.ctx)
    expect(its('p1')).toBeUndefined()
    expect(its('p2')!.backups).toHaveLength(1)
    then = () => { site.homesUnread = true }
    hours(site, 1)
    site.homes = { 'agenthix-2': ['p2'] }
    await hourlyTick(site.ctx)
    expect(its('p2')).toMatchObject({ backups: [{}], failed: { why: "which machine keeps it can't be told now" } })
  })

  it('counts none that a machine which was away in between may have made empty', async () => {
    const { restic } = site.backups
    site.ctx.backupIO.restic = async (call, ...more) => { const r = await restic(call, ...more); if (call.script) site.mounts['agenthix-2'] = '900'; return r }
    await hourlyTick(site.ctx)
    expect(its('p1')).toMatchObject({ backups: [], failed: { why: 'agenthix-2 stopped answering' } })
  })
})

describe('what is cleared @SC-2681', { timeout: 60_000 }, () => {
  const kept = () => repository(`${HERE}/agenthix-2`)!.snapshots.map(s => s.id)
  const days = async (n: number) => { for (let i = 0; i < n; i++) { hours(site, 24); await hourlyTick(site.ctx) } }

  it('is what is past its hours and days, once a day, with what no record names', async () => {
    for (let i = 0; i < 30; i++) {
      await hourlyTick(site.ctx)
      hours(site, 1)
    }
    const [oldest] = its('p1')!.backups
    await days(20)
    const { backups } = its('p1')!
    expect(backups).not.toContainEqual(oldest)
    expect(backups.length).toBeLessThanOrEqual(HOURLY.hoursKept + HOURLY.daysKept)
    expect(new Set(kept())).toEqual(new Set([...backups, ...its('p2')!.backups].map(b => b.snapshot)))
    const forgets = site.backups.repositories.asked.filter(a => a[0] === 'forget').length
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(site.backups.repositories.asked.filter(a => a[0] === 'forget')).toHaveLength(forgets)
  })

  it('is never the newest of a project, however old, and all of a deleted one only in time', async () => {
    await hourlyTick(site.ctx)
    site.backups.repositories.someUnread = ['/files/projects/p1/a']
    has('agenthix-2', 'p1')
    await days(3)
    expect(its('p2')!.backups).toHaveLength(1)
    await days(20)
    expect(its('p2')).toBeUndefined()
    expect(kept()).toEqual([its('p1')!.backups[0]!.snapshot])
  })

  it.each([['moves', { moving: { project: 'p1', from: 'agenthix-2', to: 'agenthix-3' } }], ['has something left where it was', { left: { 'agenthix-3': ['p1'] } }]])('is nothing of a project while it %s', async (_, how) => {
    await hourlyTick(site.ctx)
    const [oldest] = its('p1')!.backups
    Object.assign(site, how)
    await days(50)
    expect(its('p1')!.backups).toContainEqual(oldest)
    expect(kept()).toContain(oldest!.snapshot)
    delete site.moving
    delete site.left
    await days(2)
    expect(its('p1')!.backups).not.toContainEqual(oldest)
  })

  it('is nothing from before a person had the Site put back, and each project has a new one at once', async () => {
    await hourlyTick(site.ctx)
    const [before] = its('p1')!.backups
    keepFromBefore(site.ctx)
    minutes(1)
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(newestOf(its('p1'))!.at).toBe(now())
    await days(20)
    expect(its('p1')!.backups).toContainEqual({ ...before, before: true })
    expect(kept()).toContain(before!.snapshot)
  })

  it("is not what the first machine's own backup names, though a later one of the hour is there", async () => {
    has('agenthix-1', 'p9')
    await days(2)
    const { with: named, keptOn } = newestOf(itself())!
    minutes(1)
    site.soon[`${ROOT}/${SOON}`] = ['p9']
    expect(await hourlyTick(site.ctx)).toBe('soon')
    site.backups.failDump.add(site.ctx.names.siteDatabase)
    await days(2)
    const snapshots = repository(`${HOMES}/${keptOn}/kept-backups/agenthix-1`)!.snapshots.map(s => s.id)
    expect(named).toHaveLength(1)
    expect(snapshots).toEqual(expect.arrayContaining(named!))
  })
})

describe('the machine that keeps the first one\'s @SC-2629', () => {
  const at = new Date('2026-12-24T03:00:00Z')
  const node = (machine: string, answers = true, free = 50) => ({ machine, answers, since: null, takesWork: true, disk: { freeBytes: free, totalBytes: 100 } })
  it('stays the same while it answers, and for a day after its last one', () => {
    const before = { keptOn: 'b', at: '2026-12-23T04:00:00Z' }
    expect(keeperFor(before, [node('b', true, 20), node('c')], at)).toBe('b')
    expect(keeperFor(before, [node('b', false), node('c')], at)).toBe('b')
    expect(keeperFor({ ...before, at: '2026-12-22T04:00:00Z' }, [node('b', false), node('c')], at)).toBe('c')
  })
  it('is another while it leaves the Site or once it has left, unless there is no other', () => {
    const before = { keptOn: 'b', at: '2026-12-24T02:00:00Z' }
    const leaving = { ...node('b'), takesWork: false }
    expect(keeperFor(before, [leaving, node('c')], at)).toBe('c')
    expect(keeperFor(before, [leaving], at)).toBe('b')
    expect(keeperFor(before, [leaving, node('c', false)], at)).toBe('b')
    expect(keeperFor(before, [node('c')], at)).toBe('c')
  })
  it('has another take its place at once when it has left, not at the next hour', async () => {
    const { wentWith } = await import('../take')
    has('agenthix-1', 'p9')
    has('agenthix-2')
    site.nodes['agenthix-3'] = { free: 20 }
    await hourlyTick(site.ctx)
    expect(its('p9')!.backups[0]!.keptOn).toBe('agenthix-2')
    delete site.nodes['agenthix-2']
    const { cluster } = installationOf(site.ctx.state)
    recordCluster(site.ctx.state, { ...cluster!, others: cluster!.others!.filter(o => o.machine !== 'agenthix-2') })
    wentWith(site.ctx, 'agenthix-2')
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect([itself(), its('p9')]).toMatchObject([{ backups: [{ keptOn: 'agenthix-3' }] }, { backups: [{ keptOn: 'agenthix-3' }] }])
    expect(await hourlyTick(site.ctx)).toBeNull()
  })
})

describe('a project a Computer pushed to @SC-2629', () => {
  const asked = `${HOMES}/agenthix-3/${SOON}`
  it('is backed up at once, as in an hour, on any machine', async () => {
    has('agenthix-1', 'p9')
    await hourlyTick(site.ctx)
    minutes(1)
    site.soon[`${HOMES}/agenthix-2/${SOON}`] = ['p1', '.x', 'a b']
    site.soon[`${ROOT}/${SOON}`] = ['p9']
    expect(await hourlyTick(site.ctx)).toBe('soon')
    expect(['p1', 'p2', 'p9'].map(p => its(p)!.backups.length)).toEqual([2, 1, 2])
    expect(newestOf(its('p1'))!.at).toBe(now())
    expect(site.soon[`${HOMES}/agenthix-2/${SOON}`]).toEqual(['.x', 'a b'])
    expect(await hourlyTick(site.ctx)).toBeNull()
  })

  it('is backed up once it has moved, when that was asked while the list still had it where it was @SC-2681', async () => {
    has('agenthix-3', 'p1')
    site.moving = { project: 'p1', from: 'agenthix-2', to: 'agenthix-3' }
    await hourlyTick(site.ctx)
    minutes(1)
    site.soon[asked] = ['p1']
    expect(await hourlyTick(site.ctx)).toBeNull()
    expect(site.soon[asked]).toEqual(['p1'])
    site.homes = { 'agenthix-3': ['p1'] }
    delete site.moving
    expect(await hourlyTick(site.ctx)).toBe('soon')
    expect(newestOf(its('p1'))!.machine).toBe('agenthix-3')
    expect(site.soon[asked]).toEqual([])
  })

  it('is tried again after ten minutes when it fails', async () => {
    await hourlyTick(site.ctx)
    minutes(1)
    site.backups.repositories.someUnread = ['/files/projects/p1/a']
    site.soon[`${HOMES}/agenthix-2/${SOON}`] = ['p1', 'p2']
    await hourlyTick(site.ctx)
    expect([its('p1')!.backups.length, its('p2')!.backups.length]).toEqual([1, 2])
    site.backups.repositories.someUnread = false
    expect(await hourlyTick(site.ctx)).toBeNull()
    minutes(10)
    expect(await hourlyTick(site.ctx)).toBe('taken')
    expect(its('p1')!.backups).toHaveLength(2)
  })
})
