import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  homes: [] as { projectId: string; machine: string; leftOn: string | null }[],
  runs: 0, going: 0,
}))
vi.mock('#db', () => {
  const none = { count: vi.fn(async () => 0) }
  return { prisma: {
    agentRun: { count: vi.fn(async ({ where }: { where: { status?: unknown } }) => (where.status ? db.going : db.runs)) },
    executorRun: none, branchCopy: none, livePreview: none,
    projectHome: {
      findUnique: vi.fn(async ({ where }: { where: { projectId: string } }) => db.homes.find(h => h.projectId === where.projectId) ?? null),
      findMany: vi.fn(async () => db.homes.filter(h => h.leftOn)),
      upsert: vi.fn(async ({ create }: { create: (typeof db.homes)[number] }) => { db.homes = [...db.homes.filter(h => h.projectId !== create.projectId), create] }),
      updateMany: vi.fn(async ({ where, data }: { where: { projectId: string }; data: { leftOn: null } }) => { for (const h of db.homes) if (h.projectId === where.projectId) Object.assign(h, data) }),
    },
  } }
})
const removed = vi.hoisted(() => vi.fn(async (_: unknown) => {}))
vi.mock('../../../agents/runtime/AgentContainerManager', () => ({ agentContainerManager: { removeContainersFor: removed } }))

import type { MoveBackupAsk } from '@agenthix/core'
import type { ContentHandler } from '../../hq/content/contentMethods'
import type { ChannelMethod } from '../../hq/channelMethods'
import { setHereForTests, type Here } from '../../../agents/cluster/here'
import { HomeLine } from '../homeLine'
import { HomeLinks, setHomeLinks } from '../homeLinks'
import { homesNow, setHomes } from '../homes'
import { clearLeft } from '../leftBehind'
import { NotBackedUp } from '../moveBackup'
import { moveHome, NotMoved } from '../moveHome'
import { endMove, projectLocks, whileKept } from '../moveLock'
import { intoStream, MOVE } from '../moveSteps'
import { expecting, say } from '../placing'
import { receiveTrees, sendTrees, type Sent } from '../treeCopy'

const TWO = { all: ['agenthix-1', 'agenthix-2'], leaving: {} }
const TIMES = { quietMs: 60, lookMs: 20, lockMs: 500, quietWithinMs: 60_000, finishMs: 60_000, aheadMs: 5_000, aheadBytesPerMs: 1_000, lockedBackupMs: 5_000, answerMs: 10, stalledMs: 5_000 }
let base: string
let near: string
let far: string
let links: HomeLinks
let lines: HomeLine[]
let port: number
let asked: string[]
let farQuiet: () => { busy: boolean; runs: string }
/** What the first machine's host service was asked, and what it answers; null for nothing. */
let backups: string[]
let answer: (ask: MoveBackupAsk) => object | null | Promise<object | null>
let looking: NodeJS.Timeout
const OK = { ok: true, at: '2026-12-01T10:00:00Z', keptOn: 'agenthix-1' }

function hostService(): NodeJS.Timeout {
  const dir = path.join(near, 'run/move-backups')
  const seen = new Set<string>()
  return setInterval(() => {
    void (async () => {
      for (const name of await fs.readdir(dir).catch(() => [])) {
        if (!name.endsWith('.ask.json')) continue
        const ask = JSON.parse((await read(near, `run/move-backups/${name}`)) ?? '{}') as MoveBackupAsk
        if (!ask.id || seen.has(ask.id)) continue
        seen.add(ask.id)
        backups.push(ask.when)
        const its = await answer(ask)
        if (its) await fs.writeFile(path.join(dir, `${ask.project}.answer.json`), JSON.stringify({ id: ask.id, ...its }))
      }
    })().catch(() => {})
  }, 10)
}

const FILE = 'projects/p1/container/files/a.txt'
const LOGIN = 'homes/users/ann/p1/login'
const write = async (root: string, file: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await fs.writeFile(path.join(root, file), text)
}
const read = (root: string, file: string) => fs.readFile(path.join(root, file), 'utf8').catch(() => null)
const homesFile = async () => JSON.parse((await read(near, 'run/homes.json'))!) as { machines: Record<string, string[]> }

/** A further machine's process, with a folder of its own. */
async function process(machine: string, root: string): Promise<void> {
  const [sent, changed]: [Sent, Set<string>] = [new Map(), new Set()]
  const methods: Record<string, ChannelMethod> = {
    [MOVE.quiet]: async () => { asked.push('quiet'); return farQuiet() },
    [MOVE.size]: async () => 1_000,
    [MOVE.stop]: async () => { asked.push('stop') },
    [MOVE.adopt]: async (params) => {
      asked.push('adopt')
      for (const folder of (params as { folders: string[] }).folders) {
        await fs.mkdir(path.dirname(path.join(root, folder)), { recursive: true })
        await fs.rename(path.join(root, 'run/arriving', folder), path.join(root, folder))
      }
    },
    [MOVE.leave]: async () => { asked.push('leave') },
    [MOVE.forget]: async () => { asked.push('forget') },
  }
  const streams: Record<string, ContentHandler> = {
    'move.silent': async () => { await new Promise(() => {}) },
    [MOVE.receive]: async (stream, params) => {
      await fs.mkdir(path.join(root, 'run/arriving'), { recursive: true })
      const folders = await receiveTrees(stream.iterator({ destroyOnReturn: false }), path.join(root, 'run/arriving'), () => true, (params as { last: boolean }).last)
      stream.end(JSON.stringify(folders))
    },
    [MOVE.send]: async (stream, params) => {
      await sendTrees(root, ['projects/p1'], sent, intoStream(stream), { changed, last: (params as { last: boolean }).last })
      stream.end()
    },
  }
  const line = new HomeLine({ address: `127.0.0.1:${port}`, machine, root, methods: () => methods, streams: () => streams, onHqOpen: () => {}, beatMs: 50 })
  lines.push(line)
  await line.start()
  line.open()
  await vi.waitFor(() => expect(links.ready().has(machine)).toBe(true))
}

beforeEach(async () => {
  base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'move-home-')))
  ;[near, far] = [path.join(base, 'near'), path.join(base, 'far')]
  for (const root of [near, far]) await fs.mkdir(path.join(root, 'run'), { recursive: true })
  vi.stubEnv('SECRETS_MASTER_KEY', randomBytes(32).toString('base64'))
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  vi.stubEnv('SITE_ROOT', near)
  setHereForTests({ api: { call: async () => ({ items: [] }) }, site: { machine: 'agenthix-1', root: near } } as unknown as Here)
  setHomes({})
  asked = []
  backups = []
  answer = () => OK
  looking = hostService()
  Object.assign(db, { homes: [], runs: 1, going: 0 })
  farQuiet = () => ({ busy: false, runs: '1 0' })
  removed.mockClear()
  links = new HomeLinks({ siteId: 'site-1', hqState: () => 'disconnected', sendEvent: () => {} })
  setHomeLinks(links)
  lines = []
  port = await links.listen(0, '127.0.0.1')
  await process('agenthix-2', far)
})
afterEach(async () => {
  clearInterval(looking)
  for (const line of lines) line.stop()
  links.stop()
  setHomeLinks(null); setHomes({}); setHereForTests(undefined); vi.unstubAllEnvs()
  await fs.rm(base, { recursive: true, force: true })
})

it('has the list on the disk before what it left is removed, so that a power cut brings no earlier one back @SC-2638', async () => {
  await write(near, FILE, 'one')
  await write(near, LOGIN, 'secret')
  const some = await fs.open(near)
  const handles = Object.getPrototypeOf(some) as fs.FileHandle
  await some.close()
  const sync = handles.sync
  const rename = fs.rename
  const kept: string[] = []
  vi.spyOn(handles, 'sync').mockImplementation(async function (this: fs.FileHandle) {
    kept.push((await this.stat()).isDirectory() ? 'folder' : 'file')
    return sync.call(this)
  })
  vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
    if (String(to).endsWith('homes.json')) kept.push('list')
    return rename(from, to)
  })
  await moveHome('p1', 'agenthix-2', undefined, TIMES)
  vi.restoreAllMocks()
  const lists = kept.flatMap((k, i) => (k === 'list' ? [[kept[i - 1], kept[i + 1]]] : []))
  expect(lists.length).toBeGreaterThan(0)
  for (const its of lists) expect(its).toEqual(['file', 'folder'])
})

it('moves a project with what changed on the way, and removes what it left once it is backed up elsewhere @SC-2638', async () => {
  await write(near, FILE, 'one')
  await write(near, LOGIN, 'secret')
  await write(near, 'projects/p2/container/files/b.txt', 'other')
  await write(near, 'run-scratch/projects/p1/x', 'again')
  let looks = 0
  removed.mockImplementation(async () => {
    // Between the first copy and the last.
    if (looks++ === 0) await write(near, FILE, 'two and longer')
  })
  await moveHome('p1', 'agenthix-2', undefined, TIMES)
  expect(await read(far, FILE)).toBe('two and longer')
  expect(await read(far, LOGIN)).toBe('secret')
  expect(await read(far, 'projects/p2/container/files/b.txt')).toBeNull()
  expect(homesNow()).toEqual({ p1: 'agenthix-2' })
  expect(backups).toEqual(['ahead', 'locked'])
  expect(await read(near, FILE)).toBe('two and longer')
  await clearLeft(TWO)
  expect(await read(near, FILE)).toBe('two and longer')
  await vi.waitFor(async () => {
    await clearLeft(TWO)
    expect(db.homes).toEqual([{ projectId: 'p1', machine: 'agenthix-2', leftOn: null }])
  })
  expect(backups).toEqual(['ahead', 'locked', 'arrived'])
  expect((await homesFile()).machines).toEqual({ 'agenthix-2': ['p1'] })
  for (const gone of [FILE, LOGIN, 'run-scratch/projects/p1/x']) expect(await read(near, gone), gone).toBeNull()
  expect(await read(near, 'projects/p2/container/files/b.txt')).toBe('other')
})

it('waits for its work, and starts the quiet minute again when something ran @SC-2638', async () => {
  await write(near, FILE, 'one')
  db.going = 1
  const moving = moveHome('p1', 'agenthix-2', undefined, { ...TIMES, quietMs: 200 })
  await vi.waitFor(async () => expect((await homesFile()).machines).toEqual({ 'agenthix-2': ['p1'] }))
  await new Promise(r => setTimeout(r, 120))
  expect(homesNow()).toEqual({})
  expect(await homesFile()).toMatchObject({ moving: { project: 'p1', from: 'agenthix-1', to: 'agenthix-2', waitsFor: 'run' } })
  Object.assign(db, { going: 0 })
  await new Promise(r => setTimeout(r, 100))
  db.runs = 2
  await new Promise(r => setTimeout(r, 150))
  expect(homesNow()).toEqual({})
  await moving
  expect(homesNow()).toEqual({ p1: 'agenthix-2' })
})

it('leaves the project where it was when it is no longer to move, and when the other machine goes away @SC-2638', async () => {
  await write(near, FILE, 'one')
  await expect(moveHome('p1', 'agenthix-2', { stillWanted: async () => false }, TIMES)).rejects.toThrow(NotMoved)
  expect(asked).toEqual(['forget'])
  expect(await fs.readdir(path.join(near, 'run/move-backups'))).not.toContain('p1.ask.json')
  removed.mockImplementationOnce(async () => { lines[0]!.stop() })
  await expect(moveHome('p1', 'agenthix-2', undefined, TIMES)).rejects.toThrow()
  expect(homesNow()).toEqual({})
  expect(db.homes).toEqual([])
  expect((await homesFile()).machines).toEqual({})
  expect(await read(near, FILE)).toBe('one')
})

it('moves one back to the first machine, and sets aside what is there of it @SC-2638', async () => {
  setHomes({ p1: 'agenthix-2' })
  await write(far, FILE, 'newer')
  await write(near, FILE, 'older')
  await moveHome('p1', 'agenthix-1', undefined, TIMES)
  expect(await read(near, FILE)).toBe('newer')
  const [copy] = await fs.readdir(path.join(near, 'older-copies'))
  expect(await read(near, `older-copies/${copy}/${FILE}`)).toBe('older')
  expect(homesNow()).toEqual({ p1: 'agenthix-1' })
})

it('moves no project again before what its last move left is removed', async () => {
  await write(near, FILE, 'one')
  db.homes = [{ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-3' }]
  await expect(moveHome('p1', 'agenthix-2', undefined, TIMES)).rejects.toThrow(NotMoved)
  expect([asked, backups]).toEqual([[], []])
})

it('moves one from a further machine to another, through this one @SC-2638', async () => {
  const other = path.join(base, 'other')
  await fs.mkdir(path.join(other, 'run'), { recursive: true })
  await process('agenthix-3', other)
  setHomes({ p1: 'agenthix-2' })
  const large = randomBytes(6 * 1024 * 1024).toString('base64')
  await write(far, FILE, 'one')
  await write(far, 'projects/p1/container/files/large.txt', large)
  const warned = vi.spyOn(globalThis.process, 'emitWarning')
  await moveHome('p1', 'agenthix-3', undefined, TIMES)
  expect(await read(other, FILE)).toBe('one')
  expect(await read(other, 'projects/p1/container/files/large.txt') === large).toBe(true)
  expect(homesNow()).toEqual({ p1: 'agenthix-3' })
  expect(asked).toEqual(expect.arrayContaining(['adopt']))
  expect(warned).not.toHaveBeenCalled()
})

it('removes what a project left once that machine answers again @SC-2638', async () => {
  db.homes = [{ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-2' }, { projectId: 'p2', machine: 'agenthix-1', leftOn: 'agenthix-3' }]
  answer = () => ({ ...OK, keptOn: 'agenthix-2' })
  const three = { all: [...TWO.all, 'agenthix-3'], leaving: {} }
  await vi.waitFor(async () => {
    await clearLeft(three)
    expect(asked).toEqual(['leave'])
  })
  expect(await homesFile()).toMatchObject({ left: { 'agenthix-3': ['p2'] } })
  expect(db.homes.map(h => h.leftOn)).toEqual([null, 'agenthix-3'])
})

it('keeps what a project left while its home does not answer, or while it is on its way back', async () => {
  db.homes = [{ projectId: 'p1', machine: 'agenthix-3', leftOn: 'agenthix-2' }, { projectId: 'p2', machine: 'agenthix-1', leftOn: 'agenthix-2' }]
  answer = () => ({ ...OK, keptOn: 'agenthix-2' })
  const three = { all: [...TWO.all, 'agenthix-3'], leaving: {} }
  const arrived = await expecting('p2', 'agenthix-2')
  await clearLeft(three)
  await vi.waitFor(async () => expect(await read(near, 'run/move-backups/p2.answer.json')).not.toBeNull())
  await clearLeft(three)
  expect(asked).toEqual([])
  expect(db.homes.map(h => h.leftOn)).toEqual(['agenthix-2', 'agenthix-2'])
  await arrived()
  await clearLeft(three)
  expect(asked).toEqual(['leave'])
})

it('never says that the project is on its way without saying that it moves, in whatever is read of the list meanwhile', async () => {
  await write(near, FILE, 'one')
  const lists: { machines: Record<string, string[]>; moving?: object; left?: Record<string, string[]> }[] = []
  const rename = fs.rename.bind(fs)
  vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
    await rename(from, to)
    if (String(to).endsWith('homes.json')) lists.push(JSON.parse(await fs.readFile(to, 'utf8')))
  })
  answer = () => OK
  await moveHome('p1', 'agenthix-2', undefined, TIMES)
  answer = ({ when }) => { if (when === 'locked') throw new Error('no'); return OK }
  await write(near, 'projects/p2/a', 'one')
  await moveHome('p2', 'agenthix-2', { stillWanted: async () => lists.length < 3 }, TIMES).catch(() => {})
  vi.restoreAllMocks()
  expect(lists.length).toBeGreaterThan(3)
  for (const { machines, moving, left } of lists) for (const id of machines['agenthix-2'] ?? []) expect(moving || left?.['agenthix-1']?.includes(id)).toBeTruthy()
})

it('locks the project while its recovery point and its last copy are made, and not before @SC-2678', async () => {
  await write(near, FILE, 'one')
  const said: unknown[] = []
  answer = async ({ when }) => {
    if (when === 'arrived') return null
    const [file, locks] = [await homesFile() as unknown as { moving: { locked?: object } }, projectLocks()]
    said.push([when, file.moving.locked, locks.length, await whileKept('p1', 'location.read', async () => 'read', 0).catch((e: Error) => e.message.slice(0, 22))])
    // Somebody writes to it past the lock: the last copy has it too.
    if (when === 'locked') await write(near, FILE, 'two')
    return OK
  }
  await moveHome('p1', 'agenthix-2', undefined, TIMES)
  expect(said).toEqual([['ahead', undefined, 0, 'read'], ['locked', { at: expect.any(String), for: 'backup' }, 1, 'This project is locked']])
  expect(projectLocks()).toEqual([])
  expect(await read(far, FILE)).toBe('two')
})

it.each([
  ['there is no room for the backup made ahead', 'ahead', { ok: false, why: 'room', needsBytes: 5e9 }, 'needs 5.0 GB'],
  ['a file cannot be read for the recovery point', 'locked', { ok: false, why: 'unread', file: 'projects/p1/x' }, "projects/p1/x can't be read"],
  ['nothing answers for the recovery point', 'locked', null, 'not made in time'],
])('gives up and unlocks at once when %s @SC-2678', async (_, at, its, why) => {
  await write(near, FILE, 'one')
  answer = ({ when }) => (when === at ? its : OK)
  const err = await moveHome('p1', 'agenthix-2', undefined, { ...TIMES, lockedBackupMs: 100 }).catch((e: unknown) => e)
  expect(err).toBeInstanceOf(NotBackedUp)
  expect((err as Error).message).toContain(why)
  expect(homesNow()).toEqual({})
  expect(asked).not.toContain('adopt')
  expect(projectLocks()).toEqual([])
  expect(await whileKept('p1', 'run.dispatch', async () => 'runs', 0)).toBe('runs')
  expect(await read(near, FILE)).toBe('one')
  expect((await homesFile()).machines).toEqual({})
  expect(await fs.readdir(path.join(near, 'run/move-backups'))).not.toContain('p1.ask.json')
})

it('gives up a copy of which nothing arrives any more', async () => {
  setHomes({ p1: 'agenthix-2' })
  await write(far, FILE, 'one')
  const open = links.open.bind(links)
  vi.spyOn(links, 'open').mockImplementation((machine, method, params) => open(machine, method === MOVE.send ? 'move.silent' : method, params))
  await expect(moveHome('p1', 'agenthix-1', undefined, { ...TIMES, stalledMs: 100 })).rejects.toThrow('Nothing of the copy arrived')
  expect(homesNow()).toEqual({ p1: 'agenthix-2' })
})

it('gives work on a machine that is to leave some time, says until when, starts no other, then stops it', async () => {
  setHomes({ p1: 'agenthix-2' })
  await write(far, FILE, 'one')
  farQuiet = () => ({ busy: !asked.includes('stop'), runs: '1 0' })
  const began = Date.now()
  const moving = moveHome('p1', 'agenthix-1', { stopsWork: true }, { ...TIMES, finishMs: 300 })
  await vi.waitFor(() => expect(projectLocks()).toEqual([{ project: 'p1', why: 'move', from: 'agenthix-2', to: 'agenthix-1', until: expect.any(String) }]))
  const [lock] = projectLocks()
  await expect(whileKept('p1', 'run.dispatch', async () => 1, 0)).rejects.toThrow('being moved')
  expect(await whileKept('p1', 'location.read', async () => 1, 0)).toBe(1)
  expect(asked).not.toContain('stop')
  await moving
  expect(asked.filter(a => a === 'stop')).toHaveLength(1)
  expect(Date.now() - began).toBeGreaterThanOrEqual(300)
  expect('until' in lock! && Date.parse(lock.until) - began).toBeGreaterThanOrEqual(300)
  expect(homesNow()).toEqual({ p1: 'agenthix-1' })
  expect(await whileKept('p1', 'run.dispatch', async () => 1, 0)).toBe(1)
})

it('gives up a move that nobody asked for when the project is never quiet, and holds none of its runs meanwhile', async () => {
  setHomes({ p1: 'agenthix-2' })
  await write(far, FILE, 'one')
  farQuiet = () => ({ busy: true, runs: '1 0' })
  const moving = moveHome('p1', 'agenthix-1', {}, { ...TIMES, quietWithinMs: 150 })
  moving.catch(() => {})
  await vi.waitFor(() => expect(asked).toContain('quiet'))
  expect(await whileKept('p1', 'run.dispatch', async () => 'runs', 0)).toBe('runs')
  await expect(moving).rejects.toThrow(NotMoved)
  expect([homesNow(), asked.includes('stop')]).toEqual([{ p1: 'agenthix-2' }, false])
})

it.each(['locked', 'ahead'])('ends at once when the project is deleted, while its backup is made: %s', async (when) => {
  setHomes({ p1: 'agenthix-2' })
  await write(far, FILE, 'one')
  answer = ask => (ask.when === when ? null : OK)
  const moving = moveHome('p1', 'agenthix-1', undefined, TIMES)
  moving.catch(() => {})
  await vi.waitFor(() => expect(backups).toContain(when))
  endMove('p1')
  await expect(moving).rejects.toThrow('It was deleted')
  expect(projectLocks()).toEqual([])
  expect(await fs.readdir(path.join(near, 'run/arriving')).catch(() => [])).toEqual([])
})

it('writes the list with the next look when it could not be written as the home changed', async () => {
  await write(near, FILE, 'one')
  const rename = fs.rename
  let full = false
  vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
    if (full && String(to).endsWith('homes.json')) throw new Error('ENOSPC')
    return rename(from, to)
  })
  answer = ({ when }) => { if (when === 'locked') setTimeout(() => { full = true }, 0); return OK }
  await expect(moveHome('p1', 'agenthix-2', undefined, TIMES)).rejects.toThrow()
  full = false
  answer = () => null
  await say({})
  vi.restoreAllMocks()
  expect((await homesFile())).toMatchObject({ machines: homesNow().p1 ? { 'agenthix-2': ['p1'] } : {} })
  expect(await homesFile()).not.toHaveProperty('moving')
})
