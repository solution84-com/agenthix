import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ runs: [] as { machine: string; awayFromHome: boolean; session: { primaryOwnerId: string } }[] }))
vi.mock('#db', () => ({ prisma: { agentRun: { findMany: vi.fn(async () => db.runs) }, projectHome: { updateMany: async () => ({ count: 0 }) } } }))
const move = vi.hoisted(() => ({ sizes: {} as Record<string, number>, moveHome: vi.fn(async (_id: string, _to: string) => {}) }))
vi.mock('../moveHome', () => ({
  NotMoved: class extends Error {},
  moveHome: move.moveHome,
  ask: async (_machine: string, method: string, { projectId }: { projectId: string }) => (method === 'move.size' ? move.sizes[projectId] : Object.keys(move.sizes)),
}))
const left = vi.hoisted(() => ({ kept: null as ReturnType<typeof import('../leftBehind').keptBy> }))
vi.mock('../leftBehind', () => ({ TRIES: 2, clearLeft: async () => {}, keptBy: () => left.kept }))
vi.mock('../moveSteps', () => ({ MOVE: { size: 'move.size', list: 'move.list' }, clearMoves: async () => {} }))

import { setHereForTests, type Here } from '../../../agents/cluster/here'
import type { ClusterApi } from '../../../agents/cluster/api'
import { setHomeLinks, type HomeLinks } from '../homeLinks'
import { homesNow, setHomes } from '../homes'
import { keepHomesFile } from '../placing'
import { overloaded, placeAll, roomFor, whyNotMoved } from '../homeUpkeep'
import { NotBackedUp } from '../moveBackup'
import { NotMoved } from '../moveHome'

let root: string
let nodes: object[]
let ready: string[]
const api = { call: async () => ({ items: nodes }) } as unknown as ClusterApi
const node = (name: string, freeBytes: number, leaving?: string) => ({
  metadata: { name, annotations: { 'agenthix.io/disk': JSON.stringify({ freeBytes, totalBytes: 1_000 }), ...(leaving ? { 'agenthix.io/leaving': leaving } : {}) } },
  spec: { unschedulable: !!leaving }, status: { conditions: [{ type: 'Ready', status: 'True' }] },
})
const homesFile = async () => JSON.parse(await fs.readFile(path.join(root, 'run/homes.json'), 'utf8')) as { cannotLeave?: unknown }
/** Each with nothing remembered from the one before. */
const look = async () => (await import('../homeUpkeep')).lookOnce(api, 'agenthix-1')

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'home-upkeep-'))
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  setHereForTests({ api, site: { machine: 'agenthix-1', root } } as unknown as Here)
  ready = ['agenthix-2', 'agenthix-3']
  nodes = [node('agenthix-1', 500), node('agenthix-2', 500), node('agenthix-3', 700)]
  db.runs = []
  left.kept = null
  move.sizes = { p1: 100, p2: 50, p3: 10 }
  move.moveHome.mockReset().mockImplementation(async (id, to) => setHomes({ ...homesNow(), [id]: to }))
  setHomes({ p1: 'agenthix-2', p2: 'agenthix-2' })
  setHomeLinks({ ready: () => new Map(ready.map(m => [m, 1])) } as unknown as HomeLinks)
})
afterEach(async () => {
  setHomeLinks(null); setHomes({}); setHereForTests(undefined); vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

it('places projects only where a fifth of the disk stays free, all of them or none @SC-2638', () => {
  const spaces = [{ machine: 'a', freeBytes: 500, totalBytes: 1_000 }, { machine: 'b', freeBytes: 400, totalBytes: 1_000 }]
  expect([roomFor(300, spaces), roomFor(301, spaces), roomFor(1, [])]).toEqual(['a', null, null])
  expect(placeAll([{ projectId: 's', bytes: 100 }, { projectId: 'l', bytes: 300 }], spaces)).toEqual([{ projectId: 'l', to: 'a' }, { projectId: 's', to: 'b' }])
  expect(placeAll([{ projectId: 's', bytes: 201 }, { projectId: 'l', bytes: 300 }], spaces)).toBeNull()
  expect(spaces[0]!.freeBytes).toBe(500)
})

it('calls a machine overloaded when half of its runs went away, and there were enough of them @SC-2638', () => {
  const runs = (n: number, projectId: string, machine: string) => Array.from({ length: n }, () => ({ projectId, machine, away: machine !== 'a' }))
  const home = () => 'a'
  expect(overloaded([...runs(10, 'p1', 'a'), ...runs(6, 'p2', 'c'), ...runs(4, 'p1', 'b')], home)).toEqual({ projectId: 'p2', to: 'c' })
  expect(overloaded([...runs(11, 'p1', 'a'), ...runs(10, 'p2', 'c')], home)).toBeNull()
  expect(overloaded(runs(19, 'p1', 'b'), home)).toBeNull()
})

it('gives up all projects of a machine that is to leave @SC-2638', async () => {
  nodes[1] = node('agenthix-2', 500, 'now')
  await look()
  expect(move.moveHome.mock.calls.map(c => c.slice(0, 2))).toEqual([['p1', 'agenthix-3'], ['p2', 'agenthix-3']])
  // What is at work on them is stopped, unlike when nobody asked for it.
  expect(move.moveHome.mock.calls.map(c => (c as unknown[])[2])).toEqual(Array(2).fill({ stillWanted: expect.any(Function), stopsWork: true }))
})

it('says why a machine cannot leave, for as long as it is asked @SC-2638', async () => {
  nodes = [node('agenthix-1', 250), node('agenthix-2', 500, 'now'), node('agenthix-3', 250)]
  await look()
  expect(await homesFile()).toMatchObject({ cannotLeave: [{ machine: 'agenthix-2', asked: 'now', why: 'room' }] })
  ready = ['agenthix-3']
  await look()
  expect(await homesFile()).toMatchObject({ cannotLeave: [{ why: 'silent' }] })
  // As the machines answer when it is asked, not as of the last look.
  const { olderCopiesNow } = await import('../homeUpkeep')
  expect(olderCopiesNow().silent).toEqual(['agenthix-2'])
  ready = []
  expect(olderCopiesNow().silent).toEqual(['agenthix-2', 'agenthix-3'])
  nodes[1] = node('agenthix-2', 500)
  await look()
  expect((await homesFile()).cannotLeave).toBeUndefined()
  expect(move.moveHome).not.toHaveBeenCalled()
})

it('moves the largest project that fits off a machine whose disk is nearly full, then rests @SC-2638', async () => {
  move.sizes.p1 = 900
  nodes[1] = node('agenthix-2', 90)
  await keepHomesFile()
  await look()
  expect(move.moveHome.mock.calls.map(c => c.slice(0, 2))).toEqual([['p2', 'agenthix-3']])
  await look()
  expect(move.moveHome).toHaveBeenCalledTimes(1)
})

it('gives up a move that nobody asked for once a machine is to leave', async () => {
  move.sizes = { p1: 100 }
  setHomes({ p1: 'agenthix-2' })
  nodes[1] = node('agenthix-2', 90)
  vi.useFakeTimers({ now: Date.now() + 48 * 60 * 60_000, toFake: ['Date'] })
  try {
    await look()
  } finally {
    vi.useRealTimers()
  }
  const { stillWanted, stopsWork } = (move.moveHome.mock.calls[0] as unknown[])[2] as { stillWanted: () => Promise<boolean>; stopsWork?: boolean }
  expect([await stillWanted(), stopsWork]).toEqual([true, undefined])
  nodes[2] = node('agenthix-3', 700, 'now')
  expect(await stillWanted()).toBe(false)
})

it('gives a machine up after a project failed to move twice, names it, and moves the others @SC-2638', async () => {
  nodes[1] = node('agenthix-2', 500, 'one')
  await keepHomesFile()
  move.moveHome.mockImplementation(async (id, to) => {
    if (id === 'p1') throw new Error('ENOSPC: no space left on device, write')
    setHomes({ ...homesNow(), [id]: to })
  })
  await look()
  expect(homesNow()).toEqual({ p1: 'agenthix-2', p2: 'agenthix-3' })
  expect((await homesFile()).cannotLeave).toBeUndefined()
  await look()
  expect((await homesFile()).cannotLeave).toEqual([{ machine: 'agenthix-2', asked: 'one', why: 'full', project: 'p1' }])
  await look()
  expect(move.moveHome.mock.calls.filter(c => c[0] === 'p1')).toHaveLength(2)
  // Asked anew, it is tried anew.
  nodes[1] = node('agenthix-2', 500, 'two')
  await look()
  expect(move.moveHome.mock.calls.filter(c => c[0] === 'p1')).toHaveLength(3)
  expect((await homesFile()).cannotLeave).toBeUndefined()
})

it('never gives up a project that is only at work @SC-2638', async () => {
  nodes[1] = node('agenthix-2', 500, 'busy')
  await keepHomesFile()
  move.moveHome.mockRejectedValue(new NotMoved('Something ran on it just then'))
  for (let i = 0; i < 5; i++) await look()
  expect((await homesFile()).cannotLeave).toBeUndefined()
})

it('empties two machines that are to leave, and says of each why it cannot @SC-2638', async () => {
  setHomes({ p1: 'agenthix-2', p2: 'agenthix-3' })
  nodes = [node('agenthix-1', 500), node('agenthix-2', 500, 'now'), node('agenthix-3', 700, 'then')]
  ready = ['agenthix-3']
  await look()
  expect(homesNow()).toEqual({ p1: 'agenthix-2', p2: 'agenthix-1' })
  expect((await homesFile()).cannotLeave).toEqual([{ machine: 'agenthix-2', asked: 'now', why: 'silent' }])
})

it('tells a full disk and a copy that differs from any other failure', () => {
  expect([new Error('ENOSPC: no space left on device'), new Error('a/b is not the same as the one it was copied from'), new Error('a/b did not arrive'), new Error('The copy was given up')].map(e => whyNotMoved(e).why)).toEqual(['full', 'different', 'different', 'failed'])
})

it('names the file that kept a project from being backed up, and says when there is no room for a backup', async () => {
  nodes[1] = node('agenthix-2', 500, 'unread')
  await keepHomesFile()
  move.moveHome.mockRejectedValue(new NotBackedUp({ id: '1', ok: false, why: 'unread', file: 'projects/p1/a' }))
  for (let i = 0; i < 2; i++) await look()
  expect((await homesFile()).cannotLeave).toEqual([{ machine: 'agenthix-2', asked: 'unread', why: 'backup', project: 'p1', file: 'projects/p1/a' }])
  nodes[1] = node('agenthix-2', 500, 'full')
  const full = new NotBackedUp({ id: '1', ok: false, why: 'room', needsBytes: 12.3e9 })
  expect(full.message).toContain('needs 12.3 GB')
  move.moveHome.mockRejectedValue(full)
  for (let i = 0; i < 2; i++) await look()
  expect((await homesFile()).cannotLeave).toEqual([{ machine: 'agenthix-2', asked: 'full', why: 'backupRoom', project: 'p1' }])
})

it('says why a machine without projects cannot leave: one that left it is backed up nowhere else', async () => {
  setHomes({ p1: 'agenthix-3' })
  nodes[1] = node('agenthix-2', 500, 'now')
  left.kept = { why: 'backup', project: 'p1', file: 'projects/p1/a' }
  await look()
  expect((await homesFile()).cannotLeave).toEqual([{ machine: 'agenthix-2', asked: 'now', why: 'backup', project: 'p1', file: 'projects/p1/a' }])
})
