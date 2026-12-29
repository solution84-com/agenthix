import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { parseCommand } from '../../cli/commands'
import { runCommand, type Io, type Send } from '../../cli/run'
import { install } from '../../install/install'
import { ownerHandler } from '../../owner/dispatch'
import { readStore } from '../../scheduled/store'
import { tickScheduled } from '../../scheduled/scheduler'
import { installed } from '../../service/context'
import { binEntries } from '../bin'
import { runningComputers } from '../runningComputers'
import { computersOn } from './computersThere'

const ADDRESS = 'https://hq.acme.example'
const HQ = { op: 'erase', target: 'hq', confirmAddress: ADDRESS }
let m: FakeMachine
const ask = (data: unknown) => ownerHandler(m.ctx)(data, () => {}) as Promise<Record<string, any>>
const downs = () => m.calls.filter(c => c[0] === 'compose' && c.includes('down')).length
const nothingChanged = () => {
  expect(downs()).toBe(0)
  expect(installed(m.ctx).site).not.toBeNull()
  expect(binEntries(m.ctx)).toEqual([])
  expect(m.up.has(m.ctx.names.siteProject)).toBe(true)
}

beforeEach(async () => {
  m = fakeMachine()
  await install(m.ctx, { address: ADDRESS }, () => {})
  m.hq['scheduled-change'] = { ok: true, text: 'Taken.' }
  m.calls.length = 0
})
afterEach(() => m.cleanup())

describe('erasing while a Computer runs @SC-843', () => {
  it('is refused before anyone is told, naming the projects and how to save the work', async () => {
    const all = computersOn(m.ctx, [{ id: 'c1', project: 'Storefront' }, { id: 'c2', project: 'Shop' }])
    const r = await ask(HQ)
    expect(r).toMatchObject({ ok: false, refusal: { code: 'conflict' } })
    expect(r.refusal.message).toBe('HQ was not erased: 2 Computers run there, for the projects Storefront and Shop, and what they have not saved would be lost. To save it, release each in HQ first: open its project, choose Computers, then Release. To go on and lose it, ask again and say so.')
    nothingChanged()
    expect(readStore(m.ctx.state).entries).toEqual([])
    expect(all.deleted).toEqual([])
  })

  it('goes on for the Computers a person chose to lose, and ends them; one they were not told of keeps it from going', async () => {
    const all = computersOn(m.ctx, [{ id: 'c1', project: 'Shop' }, { id: 'c2', project: 'Storefront' }])
    expect((await ask({ ...HQ, loseComputers: ['c1'] })).refusal.message).toMatch(/^HQ was not erased: a Computer runs there, for the project Storefront, and what it has/)
    expect((await ask({ ...HQ, loseComputers: 'untold' })).refusal.message).toContain('2 Computers run there')
    nothingChanged()
    expect(await ask({ ...HQ, loseComputers: ['c1', 'c2'] })).toMatchObject({ ok: true })
    expect(all.deleted).toEqual(['agenthix-computer-c1', 'agenthix-computer-c2'])
    expect(installed(m.ctx)).toEqual({ hq: null, site: null })
  })

  it('finds one that started meanwhile once the site has stopped, removes nothing, and starts all again', async () => {
    const all = computersOn(m.ctx, [])
    const stop = m.ctx.docker.composeStop.bind(m.ctx.docker)
    m.ctx.docker.composeStop = async (project, file) => {
      if (project === m.ctx.names.siteProject) all.there = [{ id: 'c9', project: 'Shop' }]
      return stop(project, file)
    }
    const r = await ask(HQ)
    expect(r.refusal.message).toMatch(/^HQ was not erased: a Computer runs there, for the project Shop/)
    nothingChanged()
    expect(m.up.has(m.ctx.names.hqProject)).toBe(true)
    // Asked again once it was released, it takes a backup of its own.
    all.there = []
    m.ctx.docker.composeStop = stop
    expect(await ask(HQ)).toMatchObject({ ok: true })
    expect(binEntries(m.ctx)).toMatchObject([{ complete: true }])
  })

  it('looks at its time when it was scheduled, not before, and says why it did not happen', async () => {
    const all = computersOn(m.ctx, [{ id: 'c1', project: 'Shop' }])
    const at = new Date(m.ctx.now().getTime() + 60 * 60_000).toISOString()
    expect(await ask({ op: 'schedule', at, change: HQ })).toMatchObject({ ok: true })
    await m.ctx.sleep(61 * 60_000)
    await tickScheduled(m.ctx)
    expect(readStore(m.ctx.state).entries[0]?.notice?.reason).toContain('HQ was not erased: a Computer runs there, for the project Shop')
    nothingChanged()
    expect(all.deleted).toEqual([])
  })
})

describe('which Computers run @SC-843', () => {
  it('leaves out one that is being ended, and adds one that only the machine shows', async () => {
    const all = computersOn(m.ctx, [{ id: 'c1', project: 'Shop' }, { id: 'c2', ending: true }])
    expect(await runningComputers(m.ctx)).toEqual([{ id: 'c1', project: 'Shop' }])
    all.silent = { cluster: true }
    expect(await runningComputers(m.ctx)).toEqual([{ id: 'c1', project: null }, { id: 'c2', project: null }])
    all.silent = { processes: true }
    expect(await runningComputers(m.ctx)).toEqual([{ id: 'c1', project: 'Shop' }])
  })

  it("says when it can't be told, and goes on only for a person who was told that", async () => {
    const all = computersOn(m.ctx, [])
    all.silent = { cluster: true, processes: true }
    expect(await ask({ op: 'computers.read' })).toEqual({ ok: true, op: 'computers.read', result: { computers: null } })
    expect((await ask({ ...HQ, loseComputers: ['c1'] })).refusal.message).toBe("HQ was not erased: whether a Computer runs there can't be told, and what one has not saved would be lost. Ask again to go on all the same.")
    nothingChanged()
  })

  it('finishes when the cluster stopped answering, also after a first try, and says what may still run', async () => {
    const all = computersOn(m.ctx, [{ id: 'c1', project: 'Shop' }])
    all.silent = { cluster: true, processes: true }
    const said: string[] = []
    const r = await ownerHandler(m.ctx)({ ...HQ, loseComputers: 'untold' }, p => { if (p.event === 'stepDone') said.push(p.outcome) }) as Record<string, any>
    expect(r).toMatchObject({ ok: true })
    expect(installed(m.ctx)).toEqual({ hq: null, site: null })
    expect(said.at(-1)).toMatch(/^done, but its cluster did not answer, so a Computer may still run on .+agenthix uninstall removes the cluster/)
  })

  it('asks nothing of a site in Docker, which has none', async () => {
    expect(await ask({ op: 'computers.read' })).toMatchObject({ result: { computers: [] } })
  })
})

describe('agenthix hq|site erase while a Computer runs @SC-843 @SC-844', () => {
  let out: string
  let err: string
  let answers: string[]
  const io: Io = { out: t => { out += `${t}\n` }, write: t => { out += t }, err: t => { err += `${t}\n` }, ask: async () => answers.shift() ?? null }
  const send: Send = (request, onProgress) => ownerHandler(m.ctx)(request, onProgress) as Promise<Record<string, unknown>>
  const cli = (...argv: string[]) => runCommand(parseCommand(argv), send, io, '0.3.0', () => m.ctx.now())
  const flat = (s: string) => s.replace(/\s+/g, ' ')
  beforeEach(() => { out = ''; err = ''; answers = [] })

  it('lists them with their projects and asks, no being the answer unless yes is typed', async () => {
    const all = computersOn(m.ctx, [{ id: 'c1', project: 'Shop' }, { id: 'c2' }])
    answers = ['']
    expect(await cli('hq', 'erase')).toBe(1)
    expect(flat(out)).toContain('2 Computers run on the site hq-box: - Shop (Computer c1) - project not known (Computer c2) What they have not saved is lost with the erase. To save it, answer no and release each in HQ first')
    nothingChanged()
    answers = ['y', ADDRESS]
    expect(await cli('hq', 'erase')).toBe(0)
    expect(all.deleted).toHaveLength(2)
  })

  it('asks it of a site on its own machine too', async () => {
    fs.rmSync(m.ctx.state.path('hq'), { recursive: true })
    computersOn(m.ctx, [{ id: 'c1', project: 'Shop' }])
    answers = ['n']
    expect(await cli('site', 'erase')).toBe(1)
    answers = ['y', 'hq-box']
    expect(await cli('site', 'erase')).toBe(0)
    expect(installed(m.ctx).site).toBeNull()
  })
})
