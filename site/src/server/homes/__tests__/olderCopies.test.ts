import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Row = { projectId: string; machine: string; leftOn: string | null }
const db = vi.hoisted(() => ({ rows: [] as Row[], fails: false }))
vi.mock('#db', () => ({ prisma: {
  agentRun: { findMany: async () => [] },
  projectHome: {
    findUnique: async ({ where }: { where: { projectId: string } }) => {
      if (db.fails) throw new Error('the database is not there')
      return db.rows.find(r => r.projectId === where.projectId) ?? null
    },
    findMany: async () => db.rows.filter(r => r.leftOn),
    create: async ({ data }: { data: { projectId: string; machine: string } }) => { db.rows.push({ ...data, leftOn: null }) },
    updateMany: async ({ where }: { where: { projectId?: string; leftOn?: string | { notIn?: string[]; not?: null } } }) => {
      for (const r of db.rows) {
        const outside = typeof where.leftOn === 'object' && where.leftOn.notIn
        if (r.leftOn && (where.projectId ? r.projectId === where.projectId : outside ? !outside.includes(r.leftOn) : true)) r.leftOn = null
      }
    },
  },
} }))

import { DISK_ANNOTATION, homesList } from '@agenthix/core'
import type { ClusterApi } from '../../../agents/cluster/api'
import { setHereForTests, type Here } from '../../../agents/cluster/here'
import { setHomeLinks, type HomeLinks } from '../homeLinks'
import { setHomes } from '../homes'
import { lookOnce } from '../homeUpkeep'
import { clearLeft } from '../leftBehind'
import { MOVE, moveMethods } from '../moveSteps'
import { expecting, loadOldCopies, placed, say } from '../placing'

let base: string
/** The first machine's folder, and the other one's. */
let near: string
let far: string
const FILE = 'container/files/a.txt'
let nodes: string[] = []
const api = { call: async () => ({ items: nodes.map(name => ({ metadata: { name, annotations: { [DISK_ANNOTATION]: JSON.stringify({ freeBytes: name === 'agenthix-2' ? 90e9 : 30e9, totalBytes: 100e9 }) } }, spec: {}, status: { conditions: [{ type: 'Ready', status: 'True' }] } })) }) } as unknown as ClusterApi

/** Asks the real steps of a machine whose folder is `far`, as its own process does. */
async function onFar<T>(work: () => Promise<T>): Promise<T> {
  vi.stubEnv('SITE_ROOT', far)
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-2')
  vi.stubEnv('CLUSTER_SITE_LINK', '127.0.0.1:1')
  try {
    return await work()
  } finally {
    vi.stubEnv('SITE_ROOT', near)
    vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
    vi.stubEnv('CLUSTER_SITE_LINK', '')
  }
}
const write = async (root: string, project: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(root, 'projects', project, FILE)), { recursive: true })
  await fs.writeFile(path.join(root, 'projects', project, FILE), text)
}
const older = (root: string) => fs.readdir(path.join(root, 'older-copies')).catch(() => [])
const list = async () => (JSON.parse(await fs.readFile(path.join(near, 'run/homes.json'), 'utf8')) as { older?: Record<string, { project: string; folder: string; lastChanged: string | null }[]> }).older
const rows = (...its: Row[]) => {
  db.rows = its
  setHomes(Object.fromEntries(its.map(r => [r.projectId, r.machine])))
}

beforeEach(async () => {
  base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'older-')))
  ;[near, far] = [path.join(base, 'near'), path.join(base, 'far')]
  for (const root of [near, far]) await fs.mkdir(path.join(root, 'projects'), { recursive: true })
  vi.stubEnv('SITE_ROOT', near)
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  setHereForTests({ api, site: { machine: 'agenthix-1', root: near } } as unknown as Here)
  setHomeLinks({
    ready: () => new Map([['agenthix-2', 1]]), tellHomes: () => {},
    request: (_: string, method: string, params: unknown) => onFar(async () => moveMethods[method]!(params)),
  } as unknown as HomeLinks)
  db.fails = false
  nodes = []
  rows()
  await say({ older: {}, oldCopies: {} })
})
afterEach(async () => {
  setHomeLinks(null); setHomes({}); setHereForTests(undefined); vi.unstubAllEnvs()
  await fs.rm(base, { recursive: true, force: true })
})

it('sets aside what a machine that came back has of a project restored elsewhere, and says where @SC-2681', async () => {
  rows({ projectId: 'p1', machine: 'agenthix-1', leftOn: null }, { projectId: 'p2', machine: 'agenthix-2', leftOn: null })
  await write(near, 'p1', 'restored')
  await write(far, 'p1', 'newer')
  await write(far, 'p2', 'its own')
  await fs.mkdir(path.join(far, 'homes/users/ann/p1'), { recursive: true })
  await fs.utimes(path.join(far, 'projects/p1', FILE), new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T10:00:00Z'))
  await lookOnce(api, 'agenthix-1')
  const [copy] = await older(far)
  expect(copy).toMatch(/^p1-\d{13}$/)
  expect(await fs.readFile(path.join(far, 'older-copies', copy!, 'projects/p1', FILE), 'utf8')).toBe('newer')
  expect(await fs.readdir(path.join(far, 'older-copies', copy!, 'homes/users/ann'))).toEqual(['p1'])
  expect(await fs.readdir(path.join(far, 'projects'))).toEqual(['p2'])
  expect(await fs.readFile(path.join(near, 'projects/p1', FILE), 'utf8')).toBe('restored')
  await vi.waitFor(async () => {
    await lookOnce(api, 'agenthix-1')
    expect(await list()).toEqual({ 'agenthix-2': [{ project: 'p1', folder: copy, lastChanged: '2026-12-01T10:00:00.000Z' }] })
  })
  expect(await older(far)).toEqual([copy])
})

it('sets aside a project that the Site has no row of, as after its first machine came back from a backup @SC-2681', async () => {
  await write(far, 'p1', 'newer')
  await lookOnce(api, 'agenthix-1')
  expect(await older(far)).toHaveLength(1)
})

it('touches nothing while the row of a project cannot be read, whatever is remembered of it', async () => {
  await write(far, 'p1', 'its own')
  db.fails = true
  await lookOnce(api, 'agenthix-1')
  expect(await older(far)).toEqual([])
  // The row says it is at home there, which what is remembered does not.
  db.fails = false
  db.rows = [{ projectId: 'p1', machine: 'agenthix-2', leftOn: null }]
  await lookOnce(api, 'agenthix-1')
  expect(await older(far)).toEqual([])
  expect(await fs.readFile(path.join(far, 'projects/p1', FILE), 'utf8')).toBe('its own')
})

it('leaves alone a project that is on its way there', async () => {
  await write(far, 'p1', 'arriving')
  const arrived = await expecting('p1', 'agenthix-2')
  await lookOnce(api, 'agenthix-1')
  expect(await older(far)).toEqual([])
  await arrived()
})

/** What the first machine's host service says of what it is asked. */
const answered = async (project: string, answer: object) => {
  const dir = path.join(near, 'run/move-backups')
  const { id, ...ask } = JSON.parse(await fs.readFile(path.join(dir, `${project}.ask.json`), 'utf8')) as { id: string }
  await fs.writeFile(path.join(dir, `${project}.answer.json`), JSON.stringify({ id, ...answer }))
  return ask
}
const asksNow = async () => (await fs.readdir(path.join(near, 'run/move-backups'))).filter(n => n.endsWith('.ask.json'))
const OK = { ok: true, at: '2026-12-01T10:00:00Z' }

it('removes what a finished move left once the project is backed up elsewhere, and keeps no older copy of it', async () => {
  rows({ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-2' })
  await write(far, 'p1', 'the same')
  const there = async () => [await older(far), await fs.readdir(path.join(far, 'projects'))]
  await lookOnce(api, 'agenthix-1')
  await lookOnce(api, 'agenthix-1')
  expect(await there()).toEqual([[], ['p1']])
  nodes = ['agenthix-1', 'agenthix-2', 'agenthix-3']
  expect(await answered('p1', { ...OK, keptOn: 'agenthix-3' })).toEqual({ project: 'p1', from: 'agenthix-2', to: 'agenthix-1', when: 'arrived' })
  // The machine that has the backup is silent.
  await lookOnce(api, 'agenthix-1')
  expect(await there()).toEqual([[], ['p1']])
  // It is no longer the Site's, so another backup is asked for.
  nodes = ['agenthix-1', 'agenthix-2']
  await lookOnce(api, 'agenthix-1')
  expect(await there()).toEqual([[], ['p1']])
  await answered('p1', { ...OK, keptOn: 'agenthix-2' })
  await lookOnce(api, 'agenthix-1')
  expect(await there()).toEqual([[], []])
  expect(db.rows[0]!.leftOn).toBeNull()
  expect(await asksNow()).toEqual([])
})

it("keeps what was left on the Site's last machine but one while that is to leave, and asks for no backup", async () => {
  rows({ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-2' })
  await write(far, 'p1', 'the same')
  await clearLeft({ all: ['agenthix-1', 'agenthix-2'], leaving: { 'agenthix-2': 'one' } })
  expect(await fs.readdir(path.join(far, 'projects'))).toEqual(['p1'])
  expect(await fs.readdir(path.join(near, 'run/move-backups')).catch(() => [])).toEqual([])
  expect(JSON.parse(await fs.readFile(path.join(near, 'run/homes.json'), 'utf8'))).toMatchObject({ left: { 'agenthix-2': ['p1'] } })
  // It stays after all.
  await clearLeft({ all: ['agenthix-1', 'agenthix-2'], leaving: {} })
  await answered('p1', { ...OK, keptOn: 'agenthix-2' })
  await clearLeft({ all: ['agenthix-1', 'agenthix-2'], leaving: {} })
  expect(await fs.readdir(path.join(far, 'projects'))).toEqual([])
})

it('keeps what is there when a project arrives, and has a restored one backed up soon', async () => {
  const arrive = async (text: string, restored?: true) => {
    await write(path.join(far, 'run/arriving/p1'), 'p1', text)
    await onFar(async () => moveMethods[MOVE.adopt]!({ projectId: 'p1', folders: ['projects/p1'], restored }))
    return fs.readFile(path.join(far, 'projects/p1', FILE), 'utf8')
  }
  rows({ projectId: 'p1', machine: 'agenthix-1', leftOn: null })
  await write(far, 'p1', 'older')
  expect(await arrive('one')).toBe('one')
  const [copy] = await older(far)
  expect(await fs.readFile(path.join(far, 'older-copies', copy!, 'projects/p1', FILE), 'utf8')).toBe('older')
  expect(await fs.readdir(path.join(far, 'run/back-up-soon')).catch(() => [])).toEqual([])
  expect(await arrive('two', true)).toBe('two')
  expect(await fs.readdir(path.join(far, 'run/back-up-soon'))).toEqual(['p1'])
})

it('refuses to set aside a project that the machine keeps, and keeps nothing of an empty one', async () => {
  rows({ projectId: 'p1', machine: 'agenthix-2', leftOn: null })
  await write(far, 'p1', 'its own')
  await expect(onFar(async () => moveMethods[MOVE.setAside]!({ projectId: 'p1' }))).rejects.toThrow(/keeps that project/)
  await fs.mkdir(path.join(far, 'projects/p3'))
  await lookOnce(api, 'agenthix-1')
  expect([await older(far), await fs.readdir(path.join(far, 'projects'))]).toEqual([[], ['p1']])
})

it('removes nothing by what the rows of a restored backup say was left, once for each restore @SC-2676', async () => {
  const left = () => rows({ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-2' })
  await write(far, 'p1', 'made since')
  await fs.writeFile(path.join(near, 'restored.json'), JSON.stringify({ night: '2026-12-26', takenAt: '2026-12-26T02:00:00.000Z' }))
  left()
  await loadOldCopies()
  await lookOnce(api, 'agenthix-1')
  const [copy] = await older(far)
  expect(await fs.readFile(path.join(far, 'older-copies', copy!, 'projects/p1', FILE), 'utf8')).toBe('made since')
  left()
  await loadOldCopies()
  expect(db.rows[0]!.leftOn).toBe('agenthix-2')
})

it('forgets what was left on a machine that is no longer in the Site, so that nothing is removed under its name', async () => {
  nodes = ['agenthix-1', 'agenthix-2']
  rows({ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-3' })
  await lookOnce(api, 'agenthix-1')
  expect(db.rows[0]!.leftOn).toBeNull()
})

it('sets aside what a machine has of a project that was given up, before it is given that project anew', async () => {
  nodes = ['agenthix-1', 'agenthix-2']
  await write(far, 'p1', 'given up')
  expect(await placed({ ownerType: 'project', ownerId: 'p1' })).toBe('agenthix-2')
  // Its own folder is there from the start, so that it can be backed up and moved before it has a file.
  expect(await fs.readdir(path.join(far, 'projects/p1'))).toEqual([])
  expect(await older(far)).toHaveLength(1)
})

it('keeps a project on the first machine when the other can not be asked', async () => {
  nodes = ['agenthix-1', 'agenthix-2']
  setHomeLinks({ ready: () => new Map([['agenthix-2', 1]]), tellHomes: () => {}, request: async () => { throw new Error('no answer') } } as unknown as HomeLinks)
  expect(await placed({ ownerType: 'project', ownerId: 'p1' })).toBeNull()
  expect(db.rows).toEqual([{ projectId: 'p1', machine: 'agenthix-1', leftOn: null }])
  // The host service reads the same: no list names the machine that was asked.
  expect((JSON.parse(await fs.readFile(path.join(near, 'run/homes.json'), 'utf8')) as { machines: object }).machines).toEqual({})
})

it('sets aside the others when one can not be, and still knows the copies of a silent machine after a restart', async () => {
  await write(far, 'p1', 'one')
  await write(far, 'p2', 'two')
  setHomeLinks({
    ready: () => new Map([['agenthix-2', 1]]), tellHomes: () => {},
    request: (_: string, method: string, params: { projectId?: string }) => (method === MOVE.setAside && params.projectId === 'p1' ? Promise.reject(new Error('no')) : onFar(async () => moveMethods[method]!(params))),
  } as unknown as HomeLinks)
  await lookOnce(api, 'agenthix-1')
  expect((await older(far)).map(n => n.slice(0, 2))).toEqual(['p2'])
  await say({ older: {} })
  await fs.writeFile(path.join(near, 'run/homes.json'), homesList({ machines: {}, older: { 'agenthix-2': [{ project: 'p2', folder: 'p2-1766800000000', lastChanged: null }] } }))
  await loadOldCopies()
  await expecting('p9', 'agenthix-2').then(arrived => arrived())
  expect(Object.keys((await list())!)).toEqual(['agenthix-2'])
})
