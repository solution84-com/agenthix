import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('#db', () => ({ prisma: { projectHome: { findMany: async () => [{ projectId: 'p1', machine: 'agenthix-1', leftOn: 'agenthix-2' }] } } }))
vi.mock('../moveHome', () => ({ ask: async () => { throw new Error('nothing is removed') } }))
vi.mock('../moveSteps', () => ({ MOVE: {} }))

import { HOME_MOVES } from '@agenthix/core'
import { setHereForTests, type Here } from '../../../agents/cluster/here'
import { setHomeLinks, type HomeLinks } from '../homeLinks'
import { clearLeft, keptBy } from '../leftBehind'
import { forgetAsks } from '../moveBackup'

let root: string
const dir = () => path.join(root, 'run/move-backups')
const askedNow = async () => (JSON.parse(await fs.readFile(path.join(dir(), 'p1.ask.json'), 'utf8')) as { id: string }).id
let press: string
const look = () => clearLeft({ all: ['agenthix-1', 'agenthix-2', 'agenthix-3'], leaving: { 'agenthix-2': press } })
beforeEach(async () => {
  press = 'one'
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'left-'))
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  setHereForTests({ api: {}, site: { machine: 'agenthix-1', root } } as unknown as Here)
  setHomeLinks({ ready: () => new Map([['agenthix-2', 1], ['agenthix-3', 1]]), tellHomes: () => {} } as unknown as HomeLinks)
})
afterEach(async () => {
  vi.useRealTimers()
  setHomeLinks(null); setHereForTests(undefined); vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

it('asks a second time when the backup fails, then names the file and asks again only after a while @SC-2678', async () => {
  const fails = async (why: object = { why: 'unread', file: 'projects/p1/a' }) => {
    const id = await askedNow()
    await fs.writeFile(path.join(dir(), 'p1.answer.json'), JSON.stringify({ id, ok: false, ...why }))
    await look()
    return id
  }
  await look()
  const first = await fails()
  expect(keptBy('agenthix-2')).toBeNull()
  const second = await fails()
  expect(second).not.toBe(first)
  expect(keptBy('agenthix-2')).toEqual({ why: 'backup', project: 'p1', file: 'projects/p1/a' })
  expect(keptBy('agenthix-3')).toBeNull()
  await look()
  expect(await askedNow()).toBe(second)
  // A person mended it and tries again: what was counted before is not held against it.
  press = 'two'
  await look()
  const third = await askedNow()
  expect(third).not.toBe(second)
  expect(keptBy('agenthix-2')).toBeNull()
  await fails()
  const last = await fails({ why: 'room', needsBytes: 5 })
  expect(keptBy('agenthix-2')).toEqual({ why: 'backupRoom', project: 'p1' })
  vi.useFakeTimers({ now: Date.now() + HOME_MOVES.againMs, toFake: ['Date'] })
  await look()
  expect(await askedNow()).not.toBe(last)
  await forgetAsks()
  expect((await fs.readdir(dir())).filter(n => n.includes('.ask.'))).toEqual([])
})
