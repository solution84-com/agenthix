import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { HomeLinks } from '../homeLinks'

const db = vi.hoisted(() => ({
  sessions: [] as { id: string; primaryOwnerType: string | null; primaryOwnerId: string | null }[],
  homes: [] as { projectId: string; machine: string; leftOn?: string | null }[],
}))
vi.mock('#db', () => ({ prisma: {
  agentSession: {
    findMany: vi.fn(async () => db.sessions),
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) => db.sessions.find(s => s.id === where.id) ?? null),
  },
  agentRun: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ session: db.sessions.find(s => `run-${s.id}` === where.id) })) },
  workspace: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (where.id.startsWith('of-') ? { ownerType: 'project', ownerId: where.id.slice(3) } : null)) },
  projectHome: {
    findUnique: vi.fn(async ({ where }: { where: { projectId: string } }) => db.homes.find(h => h.projectId === where.projectId) ?? null),
    create: vi.fn(async ({ data }: { data: { projectId: string; machine: string } }) => { db.homes.push(data) }),
    deleteMany: vi.fn(async ({ where }: { where: { projectId: string } }) => { db.homes = db.homes.filter(h => h.projectId !== where.projectId) }),
  },
} }))

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setHereForTests, type Here } from '../../../agents/cluster/here'
import { answerFor, streamFor } from '../forward'
import { setHomeLinks } from '../homeLinks'
import { homesNow, setHomes } from '../homes'
import { lockProject, moveOf } from '../moveLock'

const GiB = 1024 ** 3
let root: string
let closed: string | null
const node = (name: string, freeBytes: number) => ({ metadata: { name, annotations: { 'agenthix.io/disk': JSON.stringify({ freeBytes, totalBytes: 100 * GiB }) } }, spec: { unschedulable: name === closed }, status: { conditions: [{ type: 'Ready', status: 'True' }] } })
const request = vi.fn()
const serve = vi.fn(async () => {})
const here = vi.fn(async (_: unknown): Promise<unknown> => 'here')
const listed = async () => JSON.parse(await fs.readFile(path.join(root, 'run/homes.json'), 'utf8')).machines as Record<string, string[]>

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'homes-'))
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  vi.stubEnv('SITE_ROOT', root)
  db.sessions = [{ id: 'a', primaryOwnerType: 'project', primaryOwnerId: 'far' }, { id: 'b', primaryOwnerType: null, primaryOwnerId: null }, { id: 'c', primaryOwnerType: 'project', primaryOwnerId: 'near' }]
  db.homes = []
  closed = null
  setHomes({ far: 'agenthix-2', near: 'agenthix-1' })
  setHereForTests({ api: { call: async () => ({ items: [node('agenthix-1', 30 * GiB), node('agenthix-2', 80 * GiB), node('agenthix-3', 90 * GiB)] }) }, site: { machine: 'agenthix-1', root } } as unknown as Here)
  setHomeLinks({ request, serve, tellHomes: vi.fn(), ready: () => new Map([['agenthix-2', 1]]), machines: () => ['agenthix-2', 'agenthix-3'] } as unknown as HomeLinks)
  request.mockReset().mockResolvedValue('far')
  here.mockClear().mockResolvedValue('here')
  serve.mockClear()
})
afterEach(async () => {
  setHomeLinks(null); setHomes({}); setHereForTests(undefined); vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

const at = (ownerId: string, ownerType = 'project') => ({ loc: { ownerType, ownerId, path: '' } })

it("has each request answered where its project's files are @SC-2637", async () => {
  expect(await answerFor('location.listFiles', at('far'), here)).toBe('far')
  expect(request).toHaveBeenCalledWith('agenthix-2', 'location.listFiles', at('far'), expect.anything())
  expect(here).not.toHaveBeenCalled()
  expect(await answerFor('location.listFiles', at('near'), here)).toBe('here')
  expect(await answerFor('location.listFiles', at('far', 'user'), here)).toBe('here')
  expect(await answerFor('run.cancel', { runId: 'run-a' }, here)).toBe('far')
  expect(await answerFor('run.get', { id: 'run-a' }, here)).toBe('here')
  // A workspace's folder goes with it, so it is deleted where that folder is.
  expect(await answerFor('workspace.delete', { id: 'of-far' }, here)).toBe('far')
  expect(await answerFor('workspace.delete', { id: 'of-near' }, here)).toBe('here')
  expect(await answerFor('workspace.delete', { id: 'gone' }, here)).toBe('here')
  for (const junk of [null, 7, [], {}, { loc: 3 }]) expect(await answerFor('location.listFiles', junk, here)).toBe('here')
})

it('places a new project when its first file is written, and not when one is looked for @SC-2637', async () => {
  await answerFor('location.listFiles', at('new'), here)
  expect(homesNow().new).toBeUndefined()
  // agenthix-3 has the most room, but its process doesn't answer.
  await Promise.all([answerFor('location.ensureDir', at('new'), here), answerFor('location.ensureDir', at('new'), here)])
  expect(db.homes).toEqual([{ projectId: 'new', machine: 'agenthix-2' }])
  // First, once, whatever it may still have of a project of that id is set aside.
  expect(request.mock.calls.map(c => c[1])).toEqual(['move.firstHome', 'location.ensureDir', 'location.ensureDir'])
  expect(await listed()).toEqual({ 'agenthix-2': ['far', 'new'] })
})

it('keeps a project that has files on the first machine there @SC-2637', async () => {
  await fs.mkdir(path.join(root, 'projects/old'), { recursive: true })
  await answerFor('location.ensureDir', at('old'), here)
  expect(db.homes).toEqual([{ projectId: 'old', machine: 'agenthix-1' }])
  expect(here).toHaveBeenCalled()
})

it('gives no project to a machine that is being taken out @SC-2637', async () => {
  closed = 'agenthix-2'
  await answerFor('location.ensureDir', at('new'), here)
  expect(db.homes).toEqual([{ projectId: 'new', machine: 'agenthix-1' }])
})

it("forgets a project's machine once all its files are gone, and only then @SC-2637", async () => {
  await answerFor('location.remove', at('far'), here)
  expect(homesNow().far).toBe('agenthix-2')
  request.mockRejectedValueOnce(new Error('not reached'))
  await expect(answerFor('location.remove', { ...at('far'), wholeOwner: true }, here)).rejects.toThrow()
  expect(homesNow().far).toBe('agenthix-2')
  await answerFor('location.remove', { ...at('far'), wholeOwner: true }, here)
  expect(homesNow().far).toBeUndefined()
  expect(await listed()).toEqual({})
})

it.each(['agenthix-1', 'agenthix-3'])("removes what a deleted project's move left on %s too", async (leftOn) => {
  db.homes = [{ projectId: 'far', machine: 'agenthix-2', leftOn }]
  await fs.mkdir(path.join(root, 'projects/far'), { recursive: true })
  await answerFor('location.remove', { ...at('far'), wholeOwner: true }, here)
  expect(homesNow().far).toBeUndefined()
  if (leftOn === 'agenthix-1') expect(await fs.readdir(path.join(root, 'projects'))).toEqual([])
  else expect(request).toHaveBeenCalledWith('agenthix-3', 'move.leave', { projectId: 'far' }, expect.anything())
})

it("ends a deleted project's move, and removes its files once its lock has ended", async () => {
  const { deleted, done } = moveOf('far')
  const lock = await lockProject('far', { from: 'agenthix-2', to: 'agenthix-1' }, 100)
  deleted.addEventListener('abort', () => { lock!.unlock(); done() })
  await answerFor('location.remove', at('near'), here)
  expect(deleted.aborted).toBe(false)
  await answerFor('location.remove', { ...at('far'), wholeOwner: true }, here)
  expect([deleted.aborted, homesNow().far]).toEqual([true, undefined])
})

it('asks every machine about a person or an agent, and refuses when one did not answer @SC-2637', async () => {
  expect(await answerFor('agent.stop', { handle: 'x' }, here)).toBe('here')
  expect(request.mock.calls.map(c => c[0])).toEqual(['agenthix-2', 'agenthix-3'])
  request.mockRejectedValueOnce(new Error('not reached'))
  await expect(answerFor('agent.stop', { handle: 'x' }, here)).rejects.toThrow('not reached')
  expect(here).toHaveBeenCalledTimes(2)
})

it('ends conversations where their projects are, and the rest here @SC-2637', async () => {
  request.mockResolvedValueOnce({ deleted: 1 })
  here.mockResolvedValueOnce({ deleted: 2 })
  expect(await answerFor('session.deleteMany', { userId: 'u1' }, here)).toEqual({ deleted: 3 })
  expect(request).toHaveBeenCalledWith('agenthix-2', 'session.deleteMany', { ids: ['a'] }, expect.anything())
})

it('has a file served by the process of its machine, told which line it was asked on @SC-2637', async () => {
  const ticket = `e30.${Buffer.from(JSON.stringify(at('far'))).toString('base64url')}.x`
  const own = vi.fn(async () => {})
  const stream = {} as never
  await streamFor('files.serve', own, 'relay-1')(stream, { ticket })
  expect(serve).toHaveBeenCalledWith('agenthix-2', 'files.serve', stream, { relayId: 'relay-1', params: { ticket } })
  await streamFor('files.serve', own, 'relay-1')(stream, { ticket: 'not one' })
  expect(own).toHaveBeenCalledTimes(1)
})

it('stops an agent also while a project is locked, since that touches no file', async () => {
  const lock = await lockProject('far', { from: 'agenthix-2', to: 'agenthix-1' }, 100)
  try {
    expect(await answerFor('agent.stop', { handle: 'x' }, here)).toBe('here')
  } finally {
    lock!.unlock()
  }
})
