/** An agent's work on its Computer, as the Site carries it: with whom hq says it is, and what the agent is told when it can't. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComputerInUse } from '@agenthix/core'

const stop = vi.hoisted(() => ({ now: null as (() => void) | null, stopped: false }))
vi.mock('../../agents/runtime/toolGateRuns', () => ({
  gateRunStopped: () => stop.stopped,
  untilGateRunStopped: (_: string, p: Promise<unknown>, stopped: unknown) => Promise.race([p, new Promise((resolve) => { stop.now = () => resolve(stopped) })]),
}))

import { forgetComputerOf, useComputer, type ComputerToolDeps } from '../tools'

const caller = { runId: 'r1', sessionId: 's1' }
const work = { name: 'shop-1', branch: 'computer/shop-1', from: {}, author: { name: 'Ada', email: 'ada@agents.hq.invalid' } }
const running: ComputerInUse = { computerId: 'c1', state: 'running', work }

let says: ComputerInUse[]
let answer: () => Promise<unknown>
let inUse: ReturnType<typeof vi.fn<ComputerToolDeps['inUse']>>
let ask: ReturnType<typeof vi.fn<ComputerToolDeps['ask']>>
const use = async (name: Parameters<typeof useComputer>[0], args: Record<string, unknown> = {}, by = caller) => {
  const { content, isError } = await useComputer(name, args, by, { inUse, ask, pause: async () => {} })
  return { text: content[0]!.text, failed: isError === true }
}

beforeEach(() => {
  forgetComputerOf('r1')
  stop.stopped = false
  says = [running]
  answer = async () => ({ text: 'hello' })
  inUse = vi.fn(async () => (says.length > 1 ? says.shift()! : says[0]!))
  ask = vi.fn(async () => answer())
})

describe("an agent's tools on its Computer @SC-2641", () => {
  it('are done in the Computer it has, in its own folder, asking hq once for calls close together', async () => {
    expect(await use('computer_read', { path: 'a.ts' })).toEqual({ text: 'hello', failed: false })
    await use('computer_edit', { path: 'a.ts', old: 'a', new: 'b' })
    expect(ask.mock.calls.map(([w]) => [w.computerId, w.ask, w.args])).toEqual([
      ['c1', 'read', { path: 'a.ts', work }], ['c1', 'edit', { path: 'a.ts', old: 'a', new: 'b', work }],
    ])
    expect(inUse).toHaveBeenCalledTimes(1)
  })

  it('ask hq again for the next run in the same session: it may be for someone who has none', async () => {
    await use('computer_files')
    says = [{ computerId: null }]
    expect(await use('computer_files', {}, { runId: 'r2', sessionId: 's1' })).toMatchObject({ failed: true, text: expect.stringContaining('You have no Computer') })
  })

  it('say how a command ended, or how to ask about one that goes on', async () => {
    answer = async () => ({ output: 'ok', running: false, exit: 0, seconds: 3, command: 'x' })
    expect((await use('computer_run', { command: 'true' })).text).toBe('ok\n[ended after 3 s, exit 0]')
    answer = async () => ({ output: 'listening', running: true, exit: null, seconds: 5, command: 'cmd-1' })
    expect((await use('computer_run', { command: 'serve', waitSeconds: 5 })).text).toContain('still running after 5 s; its id is cmd-1')
  })

  it('never wait longer than a harness would', async () => {
    await use('computer_run', { command: 'x', waitSeconds: 100_000 })
    expect(ask.mock.calls[0]![0].withinMs).toBeLessThan(290_000)
  })

  it('wait for one that is starting, and say what else to do for one that waits', async () => {
    says = [{ computerId: 'c1', state: 'starting', work }, { computerId: 'c1', state: 'starting', work }, running]
    expect(await use('computer_files')).toEqual({ text: 'hello', failed: false })
    forgetComputerOf('r1')
    says = [{ computerId: 'c1', state: 'waiting', place: 2, work }]
    expect(await use('computer_files')).toMatchObject({ failed: true, text: expect.stringContaining('number 2 in line') })
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('do nothing without one, and pass on what the Computer refused', async () => {
    says = [{ computerId: null }]
    expect(await use('computer_run', { command: 'ls' })).toMatchObject({ failed: true, text: expect.stringContaining('start_computer') })
    expect(ask).not.toHaveBeenCalled()
    says = [running]
    answer = async () => ({ refused: 'There is no file a.' })
    expect(await use('computer_read', { path: 'a' })).toEqual({ text: 'There is no file a.', failed: true })
  })

  it('name the command when no answer came, since it may be running, and ask hq again the next time', async () => {
    answer = async () => null
    const { text, failed } = await use('computer_run', { command: 'make' })
    expect(failed).toBe(true)
    expect(text).toContain(ask.mock.calls[0]![0].id)
    await use('computer_read', { path: 'a' })
    expect(inUse).toHaveBeenCalledTimes(2)
  })

  it('stop the command a stopped turn was waiting for', async () => {
    answer = () => new Promise(() => {})
    const going = use('computer_run', { command: 'sleep 200' })
    await vi.waitFor(() => expect(ask).toHaveBeenCalled())
    stop.now!()
    expect(await going).toEqual({ text: 'This turn has been stopped.', failed: true })
    expect(ask.mock.calls[1]![0]).toMatchObject({ ask: 'command', args: { id: ask.mock.calls[0]![0].id, stop: true } })
  })
})
