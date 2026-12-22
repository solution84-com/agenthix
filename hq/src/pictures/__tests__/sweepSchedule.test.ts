/**
 * When the picture sweep runs: once as soon as it is started, then once a day, never twice at once, and again the next
 * day after a sweep that failed. Started once, from hq's server setup.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const db = vi.hoisted(() => ({ reads: 0, ends: 0, failing: false, holdFirst: null as null | Promise<void> }))

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('wasp/server')
  // The sweep reads each subject's rows once; the agents' read counts the sweeps.
  const agents = async () => {
    db.reads += 1
    if (db.failing) throw new Error('the database is down')
    if (db.holdFirst && db.reads === 1) await db.holdFirst
    return []
  }
  const none = async () => []
  const last = async () => { db.ends += 1; return [] }
  return { ...actual, prisma: { agent: { findMany: agents }, user: { findMany: none }, team: { findMany: none }, org: { findMany: last } } }
})

const DAY = 24 * 60 * 60 * 1000
let root: string
const saved = process.env.HQ_STORAGE_ROOT

// A fresh copy of the module each test: the sweep keeps its timer in the module, and a second start does nothing.
async function sweep() {
  vi.resetModules()
  return (await import('../sweep')).startPictureSweep
}

// vi.waitFor moves a faked clock on while it waits, which would fire the day's timer early: wait on the real one.
async function until(done: () => boolean) {
  for (let i = 0; i < 400 && !done(); i++) await new Promise(resolve => setTimeout(resolve, 5))
  expect(done()).toBe(true)
}

// A sweep is over once it has read the organisation's rows, its last read, and its own folder check has settled.
async function finished(sweeps: number) {
  await until(() => db.ends === sweeps)
  await new Promise(resolve => setTimeout(resolve, 50))
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'picture-sweep-schedule-'))
  process.env.HQ_STORAGE_ROOT = root
  db.reads = 0
  db.ends = 0
  db.failing = false
  db.holdFirst = null
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
})
afterEach(() => {
  vi.useRealTimers()
  if (saved === undefined) delete process.env.HQ_STORAGE_ROOT
  else process.env.HQ_STORAGE_ROOT = saved
  fs.rmSync(root, { recursive: true, force: true })
})

describe('the picture sweep is scheduled @SC-2017', () => {
  it('sweeps when it is started, and again each day after', async () => {
    const start = await sweep()
    start()
    await finished(1)
    await vi.advanceTimersByTimeAsync(DAY - 1)
    expect(db.reads).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await finished(2)
    await vi.advanceTimersByTimeAsync(DAY)
    await finished(3)
  })

  it('is started once: a second start adds no second schedule', async () => {
    const start = await sweep()
    start()
    start()
    await finished(1)
    await vi.advanceTimersByTimeAsync(DAY)
    await finished(2)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('does not begin a sweep while the last one is still running', async () => {
    let release!: () => void
    db.holdFirst = new Promise<void>(resolve => { release = resolve })
    const start = await sweep()
    start()
    await until(() => db.reads === 1)
    await vi.advanceTimersByTimeAsync(DAY)
    expect(db.reads).toBe(1)
    release()
    await finished(1)
    await vi.advanceTimersByTimeAsync(DAY)
    await finished(2)
  })

  it('tries again the next day after a sweep that failed, and says nothing of it past the log', async () => {
    db.failing = true
    const start = await sweep()
    start()
    await until(() => db.reads === 1)
    await new Promise(resolve => setTimeout(resolve, 50))
    db.failing = false
    await vi.advanceTimersByTimeAsync(DAY)
    await finished(1)
    expect(db.reads).toBe(2)
  })
})

describe("hq's server setup starts the sweep", () => {
  it('calls startPictureSweep once, with the default day', () => {
    const setup = fs.readFileSync(path.join(__dirname, '../../server/setup.ts'), 'utf8')
    expect(setup).toMatch(/import \{ startPictureSweep \} from '\.\.\/pictures\/sweep'/)
    expect(setup.match(/\bstartPictureSweep\(\)/g)).toHaveLength(1)
  })
})
