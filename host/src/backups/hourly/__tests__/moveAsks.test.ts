import fs from 'node:fs'
import { MOVE_BACKUPS, moveBackupFiles, parseMoveBackupAnswer, type MoveBackupAsk } from '@agenthix/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { exclusive } from '../../take'
import type { MachineNow } from '../machines'
import { answerAsks, mayKeep, startMoveBackups } from '../moveAsks'
import { readHourly } from '../record'
import { hourlyTick, startHourlyBackups } from '../schedule'
import { fakeSite, HOMES, ROOT, type FakeSite } from './site'

const [ONE, TWO, THREE] = ['agenthix-1', 'agenthix-2', 'agenthix-3']
let site: FakeSite
beforeEach(() => {
  site = fakeSite()
  site.homes = { [TWO!]: ['p1'] }
  site.backups.repositories.holds.set(`${HOMES}/${TWO}`, ['p1'])
  fs.mkdirSync(at(MOVE_BACKUPS), { recursive: true })
})
afterEach(() => { site.cleanup() })
const at = (file: string) => site.ctx.state.path('site', 'data', file)
const ask = (its: Partial<MoveBackupAsk> = {}) => fs.writeFileSync(at(moveBackupFiles('p1').ask), JSON.stringify({ id: 'a1', project: 'p1', from: TWO, to: THREE, when: 'locked', ...its }))
const answered = () => { try { return parseMoveBackupAnswer(fs.readFileSync(at(moveBackupFiles('p1').answer), 'utf8')) } catch { return null } }
const backups = () => readHourly(site.ctx).projects['p1']?.backups ?? []

describe("the backup a project's move asks for @SC-2678", () => {
  it('is taken of its files where they are, kept on a third machine, read back, and answered once', async () => {
    ask()
    await answerAsks(site.ctx)
    expect(answered()).toEqual({ id: 'a1', ok: true, at: site.clock.now.toISOString(), keptOn: ONE })
    expect(fs.statSync(at(moveBackupFiles('p1').answer)).mode & 0o777).toBe(0o644)
    expect(fs.readdirSync(at(MOVE_BACKUPS)).sort()).toEqual(['p1.answer.json', 'p1.ask.json'])
    await answerAsks(site.ctx)
    expect(backups()).toHaveLength(1)
    ask({ id: 'a2' })
    await answerAsks(site.ctx)
    expect(answered()?.id).toBe('a2')
    expect(backups()).toHaveLength(2)
  })

  it.each([TWO!, ONE!].flatMap(from => [false, true].map(locked => [from, locked] as const)))('is taken while the list says that it moves from %s, locked: %s', async (from, locked) => {
    if (from === ONE) {
      site.homes = {}
      site.backups.repositories.holds.set(`${HOMES}/${TWO}`, [])
      site.backups.repositories.holds.set(ROOT, ['p1'])
    }
    // What was copied so far is there too.
    site.backups.repositories.holds.set(`${HOMES}/${THREE}`, ['p1'])
    site.moving = { project: 'p1', from, to: THREE!, ...(locked ? { locked: { at: site.clock.now.toISOString(), for: 'backup' as const } } : {}) }
    ask({ from, when: locked ? 'locked' : 'ahead' })
    await answerAsks(site.ctx)
    expect(answered()).toMatchObject({ ok: true, keptOn: from === ONE ? TWO : ONE })
    expect(backups()).toMatchObject([{ machine: from }])
  })

  it('is, once it has arrived, of its files on the new machine', async () => {
    site.homes = { [THREE!]: ['p1'] }
    site.left = { [TWO!]: ['p1'] }
    site.backups.repositories.holds.set(`${HOMES}/${THREE}`, ['p1'])
    ask({ when: 'arrived' })
    await answerAsks(site.ctx)
    expect(answered()).toMatchObject({ ok: true, keptOn: ONE })
    expect(backups()).toMatchObject([{ machine: THREE }])
  })

  it("is named by the first machine's own while it is locked there, since it may stay", async () => {
    site.homes = {}
    site.backups.repositories.holds.set(ROOT, ['p1'])
    await hourlyTick(site.ctx)
    const [last] = backups()
    site.clock.now = new Date(site.clock.now.getTime() + 60 * 60_000)
    site.moving = { project: 'p1', from: ONE!, to: THREE!, locked: { at: site.clock.now.toISOString(), for: 'backup' } }
    await hourlyTick(site.ctx)
    expect(backups()).toEqual([last])
    expect(readHourly(site.ctx).site.backups.at(-1)).toMatchObject({ at: site.clock.now.toISOString(), with: [last!.snapshot] })
  })

  describe('once it has arrived on the first machine', () => {
    const arrives = () => {
      site.homes = {}
      site.left = { [TWO!]: ['p1'] }
      site.backups.repositories.holds.set(`${HOMES}/${TWO}`, [])
      site.backups.repositories.holds.set(ROOT, ['a0', 'p1'])
      ask({ when: 'arrived', to: ONE })
    }
    beforeEach(async () => {
      site.backups.repositories.holds.set(ROOT, ['a0'])
      await hourlyTick(site.ctx)
      site.clock.now = new Date(site.clock.now.getTime() + 60_000)
      arrives()
    })

    it("counts only with the Site's own that names it, beside all others that come back with it", async () => {
      await answerAsks(site.ctx)
      expect(answered()).toBeNull()
      expect(await hourlyTick(site.ctx)).toBe('taken')
      const { projects, site: own } = readHourly(site.ctx)
      const newest = own.backups.at(-1)!
      expect(answered()).toEqual({ id: 'a1', ok: true, at: newest.at, keptOn: newest.keptOn })
      expect(newest.at).toBe(site.clock.now.toISOString())
      expect(newest.with!.toSorted()).toEqual(['a0', 'p1'].map(id => projects[id]!.backups.at(-1)!.snapshot).toSorted())
      expect(newest.keptOn).not.toBe(ONE)
      expect(await hourlyTick(site.ctx)).toBeNull()
    })

    it("is none while the Site's own can't be taken, and is asked anew", async () => {
      site.backups.failDump.add(site.ctx.names.siteDatabase)
      await hourlyTick(site.ctx)
      expect(answered()).toMatchObject({ id: 'a1', ok: false, why: 'failed' })
      site.backups.failDump.clear()
      ask({ id: 'a2', when: 'arrived', to: ONE })
      await hourlyTick(site.ctx)
      expect(answered()).toMatchObject({ id: 'a2', ok: true })
    })

    it("names the file of it that can't be read", async () => {
      site.backups.repositories.someUnread = ['/files/projects/p1/a']
      await hourlyTick(site.ctx)
      expect(answered()).toEqual({ id: 'a1', ok: false, why: 'unread', file: 'projects/p1/a' })
    })

    it('is none while no other machine that stays answers', async () => {
      site.nodes[TWO!] = { ready: false }
      site.nodes[THREE!] = { ready: false }
      await hourlyTick(site.ctx)
      expect(answered()).toEqual({ id: 'a1', ok: false, why: 'silent' })
    })
  })

  it('is taken once, however often its answer can not be written', async () => {
    ask()
    fs.mkdirSync(at(moveBackupFiles('p1').answer))
    await expect(answerAsks(site.ctx)).rejects.toThrow()
    await expect(answerAsks(site.ctx)).rejects.toThrow()
    fs.rmdirSync(at(moveBackupFiles('p1').answer))
    await answerAsks(site.ctx)
    expect(answered()).toMatchObject({ id: 'a1', ok: true })
    expect(backups()).toHaveLength(1)
  })

  it('is kept where it comes from when no third machine answers, and can be restored from there', async () => {
    ask({ to: ONE })
    site.nodes[THREE!] = { ready: false }
    await answerAsks(site.ctx)
    expect(answered()).toMatchObject({ ok: true, keptOn: TWO })
    expect(site.backups.repositories.at.has(`${HOMES}/${TWO}/kept-backups/${TWO}`)).toBe(true)
  })

  it('goes first when its project is locked meanwhile', async () => {
    site.homes = { [TWO!]: ['a0', 'p1'] }
    site.backups.repositories.holds.set(`${HOMES}/${TWO}`, ['a0', 'p1'])
    fs.writeFileSync(at(moveBackupFiles('a0').ask), JSON.stringify({ id: 'b1', project: 'a0', from: TWO, to: THREE, when: 'ahead' }))
    ask()
    await answerAsks(site.ctx)
    expect(site.backups.repositories.asked.flatMap(a => a.filter(x => x.startsWith('project=')))).toEqual(['project=p1', 'project=a0'])
  })

  it('has its files removed once the ask is gone', async () => {
    ask()
    await answerAsks(site.ctx)
    fs.rmSync(at(moveBackupFiles('p1').ask))
    await answerAsks(site.ctx)
    expect(fs.readdirSync(at(MOVE_BACKUPS))).toEqual([])
  })

  it('waits while something else has the machine, or it is locked', async () => {
    ask()
    await exclusive(site.ctx, 'backup', async () => { await answerAsks(site.ctx) })
    site.ctx.state.writeJson(['lock.json'], { id: 'x', why: 'restore', target: 'hq', at: site.clock.now.toISOString(), stage: 'start', backup: null, restoring: '' })
    await answerAsks(site.ctx)
    expect(answered()).toBeNull()
    fs.rmSync(site.ctx.state.path('lock.json'))
    const stop = startMoveBackups(site.ctx, 5)
    await expect.poll(answered).toMatchObject({ ok: true })
    stop()
  })

  it('goes before the projects of an hour that are still to come', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `q${i}`)
    site.homes = { [TWO!]: [...many, 'p1'] }
    site.backups.repositories.holds.set(`${HOMES}/${TWO}`, [...many, 'p1'])
    const { restic } = site.backups
    let first = true
    site.ctx.backupIO.restic = (call, ...more) => { if (call.script && first) { first = false; ask() } return restic(call, ...more) }
    await hourlyTick(site.ctx)
    const order = site.backups.repositories.asked.flatMap(a => a.filter(x => x.startsWith('project=')))
    expect(order.indexOf('project=p1')).toBe(20)
    expect(answered()).toMatchObject({ ok: true })
  })

  it.each([
    ["a file that can't be read", () => { site.backups.repositories.someUnread = ['/files/projects/p1/a'] }, { why: 'unread', file: 'projects/p1/a' }],
    ['no space', () => { for (const m of [ONE, TWO]) site.nodes[m!] = { free: 5 } }, { why: 'room', needsBytes: 1000 }],
    ['no space for so large a project', () => { site.backups.repositories.sizeBytes = 60e9 }, { why: 'room', needsBytes: 60e9 }],
    ['a machine that does not answer', () => { site.nodes[TWO!] = { ready: false } }, { why: 'silent' }],
    ['a home that is not known', () => { site.homesUnread = true }, { why: 'failed' }],
    ['a project that is not there', () => { site.homes = {} }, { why: 'failed' }],
    ['what was written not being what is read back', () => { site.backups.repositories.damages = true }, { why: 'failed' }],
  ])('says why there is none: %s', async (_, how, why) => {
    how()
    ask()
    await answerAsks(site.ctx)
    expect(answered()).toEqual({ id: 'a1', ok: false, ...why })
  })
})

describe('the machines that may keep it @SC-2678', () => {
  const all = (['up', 'silent', 'leaving'] as const).flatMap(a => (['up', 'silent', 'leaving'] as const).flatMap(b => (['up', 'silent', 'leaving', 'none'] as const).map(c => [a, b, c] as const)))
  const node = (machine: string, how: string): MachineNow => ({ machine, answers: how !== 'silent', takesWork: how !== 'leaving', since: null, disk: null })
  it.each(all)('are, with the one it comes from %s, the one it goes to %s and a third %s', (from, to, third) => {
    const now = [node('from', from), node('to', to), ...(third === 'none' ? [] : [node('third', third)])]
    for (const when of ['ahead', 'locked', 'arrived'] as const) {
      const got = mayKeep({ from: 'from', to: 'to', when }, now, now.length).flat().map(m => m.machine)
      expect(got).toEqual([
        ...(third === 'up' ? ['third'] : []), ...(from === 'up' ? ['from'] : []),
        ...(when !== 'arrived' && from === 'leaving' && third === 'none' && to !== 'silent' ? ['to'] : []),
      ])
    }
  })
})

it('begins none before what a host service that stopped left running has ended', async () => {
  ask()
  let tries = 0
  site.ctx.backupIO.endRestic = async () => {
    expect(backups()).toEqual([])
    if (++tries < 3) throw new Error('Docker does not answer yet')
  }
  const stop = startHourlyBackups(site.ctx, 5)
  try {
    await expect.poll(() => backups().length).toBeGreaterThan(0)
    expect(tries).toBe(3)
  } finally {
    stop()
  }
})
