import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine } from '../../../__tests__/fakeMachine'
import { eachPart, PART } from '../../parts'
import { beginOntoEmpty } from '../../partway'
import { restoreOnNewMachine } from '../../restoreEmpty'
import { listAt, openChecked } from '../../restoreSource'
import { clearOpenings } from '../openHourly'
import { newRecoveryKey, setRecoveryKey } from '../recoveryKey'
import { foldersHere, readHourly } from '../record'
import { Repository } from '../repository'
import { hourlyTick } from '../schedule'
import { ownerHandler } from '../../../owner/dispatch'
import { fakeSite, HOMES, hours, ROOT, type FakeSite } from './site'

let site: FakeSite
beforeEach(() => { site = fakeSite({ others: 1 }) })
afterEach(() => { site.cleanup() })
const FOLDER = `${HOMES}/agenthix-2/kept-backups/agenthix-1`
const repository = () => site.backups.repositories.at.get(FOLDER)!
const asKept = '/home/sam/.agenthix/backups/hourly/recovery-key'

describe('the recovery key @SC-2631', () => {
  it('opens the backup another machine keeps, and is never on that machine', async () => {
    await hourlyTick(site.ctx)
    const { key } = newRecoveryKey(site.ctx)
    expect(await setRecoveryKey(site.ctx, key.toLowerCase())).toEqual({ keptOn: 'agenthix-2' })
    expect(repository().keys).toEqual(['/home/sam/.agenthix/backups/hourly/agenthix-1.key', asKept])
    expect(fs.readFileSync(site.ctx.state.path('backups', 'hourly', 'recovery-key'), 'utf8')).toBe(key)
    expect(JSON.stringify(site.backups.repositories.asked)).not.toContain(key)
  })

  it('made before the first backup opens that one, and is given once', async () => {
    expect(await setRecoveryKey(site.ctx, newRecoveryKey(site.ctx).key)).toEqual({ keptOn: null })
    await hourlyTick(site.ctx)
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(repository().keys).toHaveLength(2)
    expect(readHourly(site.ctx).keyOn).toEqual(['agenthix-2'])
  })

  it('replaces the one before it', async () => {
    await hourlyTick(site.ctx)
    await setRecoveryKey(site.ctx, newRecoveryKey(site.ctx).key)
    await setRecoveryKey(site.ctx, newRecoveryKey(site.ctx).key)
    expect(repository().keys).toHaveLength(2)
    expect(site.backups.repositories.asked.filter(a => a[1] === 'remove')).toEqual([['key', 'remove', asKept]])
  })

  it('is refused on a machine that takes no hourly backup', () => {
    const alone = fakeMachine()
    expect(() => newRecoveryKey(alone.ctx)).toThrow(/takes none/)
    alone.cleanup()
  })
})

describe("the first machine's hourly backup, on a new machine @SC-2631", () => {
  it('is listed without a key, and gives every part of the newest whole one with it', async () => {
    const { key } = newRecoveryKey(site.ctx)
    await setRecoveryKey(site.ctx, key)
    site.backups.repositories.holds.set(ROOT, ['p1', 'p2'])
    site.backups.repositories.someUnread = ['/files/projects/p2/a']
    await hourlyTick(site.ctx)
    // An hour that stopped partway: its database is there, its manifest is not.
    hours(site, 1)
    site.backups.failDump.add(site.ctx.names.siteDatabase)
    await hourlyTick(site.ctx)
    expect(readHourly(site.ctx).site.failed?.times).toBe(1)
    const next = fakeMachine()
    const at = '/mnt/copied'
    const said: string[] = []
    next.ctx.log = line => { said.push(line) }
    fs.cpSync(site.backups.onMachine(FOLDER), next.backups.onMachine(at), { recursive: true })
    next.backups.repositories.at.set(at, { ...repository(), keys: ['any'] })
    const { backups, dir } = await listAt(next.ctx, at)
    expect(backups).toMatchObject([{ header: { kind: 'hourly', holds: ['hq', 'site'], machine: site.ctx.machine.name } }])
    const { manifest, records, withoutFiles } = await openChecked(next.ctx, { kind: 'folder', dir, name: backups[0]!.name }, key)
    expect(withoutFiles).toEqual(['p2'])
    expect(manifest.hq?.address).toBe('https://hq.acme.example')
    const parts: Record<string, string> = {}
    await eachPart(records, async (name, bytes) => {
      const all: Buffer[] = []
      for await (const b of bytes) all.push(b)
      parts[name] = Buffer.concat(all).toString()
    })
    expect(Object.keys(parts)).toEqual([PART.hqDatabase, PART.siteDatabase, PART.hqStorage, PART.siteData])
    expect(parts[PART.hqDatabase]).toMatch(/^PGDMP /)
    // The Site's folder, and each project with it from its own backup.
    expect(parts[PART.siteData]).toMatch(/^site\.txt\0[^]*\/files\/site in s\d+\0*p1\.txt\0[^]*\/files in s1\0*$/)
    expect(said.join()).toContain('Project p2 has no backup beside this one')
    expect(fs.readdirSync(path.join(next.ctx.state.root, 'backups')).filter(n => n.startsWith('.opening'))).toEqual([])
    next.cleanup()
  })

  it('leaves nothing behind when it is refused before any of it is read', async () => {
    const { key } = newRecoveryKey(site.ctx)
    await setRecoveryKey(site.ctx, key)
    await hourlyTick(site.ctx)
    const next = fakeMachine('another')
    fs.cpSync(site.backups.onMachine(FOLDER), next.backups.onMachine('/mnt/copied'), { recursive: true })
    next.backups.repositories.at.set('/mnt/copied', { ...repository(), keys: ['any'] })
    const { backups, dir } = await listAt(next.ctx, '/mnt/copied')
    await expect(openChecked(next.ctx, { kind: 'folder', dir, name: backups[0]!.name }, key)).rejects.toThrow(/is of an install named/)
    expect(fs.readdirSync(path.join(next.ctx.state.root, 'backups')).filter(n => n.startsWith('.opening'))).toEqual([])

    // Nor when what an earlier try left can't be cleared away first.
    next.ctx.names = site.ctx.names
    beginOntoEmpty(next.ctx, false)
    next.ctx.state.writeJson(['site', 'settings.json'], site.ctx.state.readJson('site', 'settings.json'))
    next.ctx.state.writePrivate(['site', 'compose.json'], '{}')
    next.ctx.docker.composeDownWithVolumes = async () => { throw new Error('Docker does not answer') }
    await expect(restoreOnNewMachine(next.ctx, { kind: 'folder', dir, name: backups[0]!.name }, key, () => {})).rejects.toThrow('Docker does not answer')
    expect(fs.readdirSync(path.join(next.ctx.state.root, 'backups')).filter(n => n.startsWith('.opening'))).toEqual([])

    // Nor once the host service starts again, after a restart in the middle of one.
    next.ctx.state.writePrivate(['backups', '.opening-0a1b2c3d'], 'words')
    clearOpenings(next.ctx.state)
    expect(fs.readdirSync(path.join(next.ctx.state.root, 'backups')).filter(n => n.startsWith('.opening'))).toEqual([])
    next.cleanup()
  })

  it('says of which projects it has only an older backup, or none that is still there, and gives the rest @SC-2678', async () => {
    const { key } = newRecoveryKey(site.ctx)
    await setRecoveryKey(site.ctx, key)
    site.backups.repositories.holds.set(ROOT, ['p1', 'p2', 'p3'])
    await hourlyTick(site.ctx)
    const at = readHourly(site.ctx).projects.p2!.backups[0]!.at
    hours(site, 1)
    site.backups.repositories.someUnread = ['/files/projects/p2/a']
    await hourlyTick(site.ctx)
    expect(readHourly(site.ctx).projects.p2!.failed?.times).toBe(1)
    // Someone deletes one that it names.
    const p3 = readHourly(site.ctx).projects.p3!.backups.at(-1)!.snapshot
    repository().snapshots = repository().snapshots.filter(s => s.id !== p3)
    const next = fakeMachine()
    fs.cpSync(site.backups.onMachine(FOLDER), next.backups.onMachine('/mnt/copied'), { recursive: true })
    next.backups.repositories.at.set('/mnt/copied', { ...repository(), keys: ['any'] })
    const { backups, dir } = await listAt(next.ctx, '/mnt/copied')
    const { records, withoutFiles, older } = await openChecked(next.ctx, { kind: 'folder', dir, name: backups[0]!.name }, key)
    await records.return(undefined)
    expect({ withoutFiles, older }).toEqual({ withoutFiles: ['p3'], older: [{ id: 'p2', at }] })
    // The person who restores it is told both.
    expect(await ownerHandler(next.ctx)({ op: 'restore.check', from: '/mnt/copied', name: backups[0]!.name, key }, () => {})).toMatchObject({ result: { withoutFiles: ['p3'], older: [{ id: 'p2', at }] } })
    next.cleanup()
  })

  it('opens one made anew where its folder was deleted, with each project in it again', async () => {
    site.backups.repositories.holds.set(ROOT, ['p1'])
    await setRecoveryKey(site.ctx, newRecoveryKey(site.ctx).key)
    await hourlyTick(site.ctx)
    site.backups.repositories.at.delete(FOLDER)
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(repository().keys).toHaveLength(2)
    const own = readHourly(site.ctx).site.backups.at(-1)!
    expect([own.without, repository().snapshots.some(s => s.id === own.with![0])]).toEqual([undefined, true])
  })

  it('is given to one made anew even when giving it fails at first', async () => {
    await setRecoveryKey(site.ctx, newRecoveryKey(site.ctx).key)
    await hourlyTick(site.ctx)
    site.backups.repositories.at.delete(FOLDER)
    const give = vi.spyOn(Repository.prototype, 'setOtherKey').mockRejectedValueOnce(new Error('no answer'))
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(readHourly(site.ctx).site.failed).toBeDefined()
    hours(site, 1)
    await hourlyTick(site.ctx)
    give.mockRestore()
    expect(repository().keys).toHaveLength(2)
  })

  it('stays beside those of a new first machine, which has a key of its own', async () => {
    await hourlyTick(site.ctx)
    const old = repository()
    old.keys = ['one of another machine']
    hours(site, 1)
    await hourlyTick(site.ctx)
    expect(site.backups.repositories.at.get(`${FOLDER}-before-${site.clock.now.getTime()}`)).toBe(old)
    expect(repository().snapshots).toHaveLength(4)
    expect(readHourly(site.ctx).site.failed).toBeUndefined()
  })

  it('takes a link or a file among the projects for no project', async () => {
    const at = site.ctx.state.path('site', 'data', 'projects')
    fs.mkdirSync(path.join(at, 'p1'), { recursive: true })
    fs.symlinkSync(path.join(at, 'itself'), path.join(at, 'itself'))
    fs.writeFileSync(path.join(at, 'a-file'), '')
    expect(foldersHere(site.ctx, 'projects')).toEqual(['p1'])
  })

  it('stays shut to another key', async () => {
    await hourlyTick(site.ctx)
    await expect(openChecked(site.ctx, { kind: 'folder', dir: FOLDER, name: 'hourly-backup.json' }, newRecoveryKey(site.ctx).key)).rejects.toThrow(/does not open this backup/)
  })
})
