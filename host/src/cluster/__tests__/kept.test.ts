import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { installationOf, recordKept } from '../../state/installation'
import { keptHere, keptOnLeaving, nameFor, olderIn, takeBack } from '../kept'
import type { Machine } from '../machine'

/** The scripts in this machine's own shell, on a folder made for the test. */
const machine = { script: (text: string, args: readonly string[] = []) => new Promise<string>((resolve, reject) => {
  try { resolve(execFileSync('sh', ['-ec', text, 'agenthix', ...args], { encoding: 'utf8', stdio: 'pipe' })) } catch (err) { reject(err as Error) }
}) } as unknown as Machine

let m: FakeMachine
let dir: string
beforeEach(() => {
  m = fakeMachine()
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kept-')))
})
afterEach(() => { m.cleanup(); fs.rmSync(dir, { recursive: true, force: true }) })

function keeps(folder: string, projects: Record<string, string | null>): void {
  for (const [id, file] of Object.entries(projects)) {
    fs.mkdirSync(path.join(folder, 'projects', id), { recursive: true })
    if (file) fs.writeFileSync(path.join(folder, 'projects', id, file), 'here')
  }
  recordKept(m.ctx.state, { machine: 'agenthix-2', folder })
}

describe("projects' files left on a machine that is in no Site", () => {
  it('are named when it joins one, without those that have moved away', async () => {
    expect(await keptHere(m.ctx, machine)).toBeUndefined()
    keeps(`${dir}/data-homes/agenthix-2`, { p1: 'a.txt', p2: null })
    expect(await keptHere(m.ctx, machine)).toEqual({ machine: 'agenthix-2', projects: ['p1'] })
    fs.rmSync(dir, { recursive: true })
    expect(await keptHere(m.ctx, machine)).toBeUndefined()
  })

  it.each(['agenthix-2', 'agenthix-3'])("go where the Site has its folder now, also under another name (%s) @SC-2681", async (node) => {
    keeps(`${dir}/data-homes/agenthix-2`, { p1: 'a.txt' })
    await takeBack(m.ctx, machine, `${dir}/other/data`, node)
    expect(fs.readFileSync(`${dir}/other/data-homes/${node}/projects/p1/a.txt`, 'utf8')).toBe('here')
    expect(installationOf(m.ctx.state).kept).toBeUndefined()
  })

  it('are remembered where they are when the machine leaves again before they were taken along @SC-2681', async () => {
    const old = `${dir}/data-homes/agenthix-2`
    const now = { machine: 'agenthix-3', folder: `${dir}/data-homes/agenthix-3` }
    expect(await keptOnLeaving(m.ctx, machine, now)).toEqual(now)
    keeps(old, { p1: 'a.txt' })
    expect(await keptOnLeaving(m.ctx, machine, now)).toEqual({ machine: 'agenthix-2', folder: old })
    // Cut short between the move of the folder and what says so.
    fs.renameSync(old, now.folder)
    expect(await keptOnLeaving(m.ctx, machine, now)).toEqual(now)
  })

  it('give it its old name also when there are very many, or one of a strange name', async () => {
    keeps(`${dir}/data-homes/agenthix-2`, Object.fromEntries([...Array.from({ length: 1_005 }, (_, i) => [`p${i}`, 'a.txt'] as const), ['not one', 'a.txt'] as const]))
    const its = await keptHere(m.ctx, machine)
    expect(its?.projects).toHaveLength(1_000)
    expect(its?.projects).not.toContain('not one')
  }, 30_000)

  it('are counted by project when they are older copies @SC-2681', async () => {
    expect(await olderIn(machine, dir)).toEqual([])
    for (const name of ['p1-1766800000000', 'p1-1766800000001', 'p-2-1766800000000']) fs.mkdirSync(path.join(dir, 'older-copies', name), { recursive: true })
    expect((await olderIn(machine, dir)).sort()).toEqual(['p-2', 'p1'])
  })

  it('are never put over what is there', async () => {
    keeps(`${dir}/data-homes/agenthix-2`, { p1: 'a.txt' })
    fs.mkdirSync(`${dir}/other/data-homes/agenthix-2`, { recursive: true })
    await expect(takeBack(m.ctx, machine, `${dir}/other/data`, 'agenthix-2')).rejects.toThrow(/there already/)
    expect(fs.existsSync(`${dir}/data-homes/agenthix-2/projects/p1/a.txt`)).toBe(true)
  })
})

describe('the name of a machine that joins', () => {
  const homes = { machines: { 'agenthix-2': ['p1', 'p2'], 'agenthix-4': [] } }
  const name = (taken: string[], keeps?: { machine: string; projects: string[] }) => nameFor('agenthix', new Set(['agenthix-1', ...taken]), homes, keeps)

  it('is its old one when the Site still looks for its projects there', () => {
    expect(name([], { machine: 'agenthix-2', projects: ['p2'] })).toBe('agenthix-2')
  })
  it('is never one under which the Site looks for projects it does not have', () => {
    expect(name([])).toBe('agenthix-3')
    expect(name(['agenthix-3'])).toBe('agenthix-4')
    expect(name([], { machine: 'agenthix-2', projects: ['other'] })).toBe('agenthix-3')
    expect(name(['agenthix-2'], { machine: 'agenthix-2', projects: ['p1'] })).toBe('agenthix-3')
    expect(nameFor('agenthix', new Set(['agenthix-1']), { machines: {}, left: { 'agenthix-2': ['p1'] } })).toBe('agenthix-3')
  })
})
