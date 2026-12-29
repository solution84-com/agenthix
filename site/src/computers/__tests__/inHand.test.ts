/** When an agent is told to go on with the Computer it has instead of a person being asked. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ create: vi.fn(async () => ({})), hq: vi.fn() }))
vi.mock('#db', () => ({ prisma: { toolCallLog: { create: h.create } } }))
vi.mock('../../server/hq/dataClient', () => ({ callHqData: h.hq, HqDataError: class extends Error {} }))

import { decideToolCall } from '../../agents/runtime/toolGate'
import { resetGateRunsForTests } from '../../agents/runtime/toolGateRuns'
import type { RunContext } from '../../agents/runtime/types'

const has = { computerId: 'c-1', state: 'running', work: { name: 'chat-1', branch: 'computer/chat-1', from: {}, author: { name: 'R', email: 'r@a.b' } } }
let context: RunContext
const start = (input: unknown = {}) => decideToolCall(context, { toolName: 'start_computer', input }, {})
const asked = () => context.deferredManifest!.tools.map(t => t.name)

beforeEach(() => {
  resetGateRunsForTests()
  h.create.mockClear()
  h.hq.mockReset().mockResolvedValue(has)
  context = {
    runId: 'run-1', sessionId: 's-1', bypassed: false, riskRules: null, allowedTools: [{ name: 'start_computer', state: 'ask' }], allowedBashPatterns: [],
    approvedManifest: { tools: [], bashPatterns: [] }, deferredManifest: { tools: [], bashPatterns: [] }, capability: { jwt: 'j', expiresAt: 0 },
  } as unknown as RunContext
})

describe('start_computer in a conversation that has a Computer @SC-2650', () => {
  it('asks nobody, and is not run either: the agent is told which it has', async () => {
    for (const input of [{}, { computer: 'c-1' }]) {
      expect(await start(input)).toEqual({ allow: false, reason: expect.stringContaining('~/work/chat-1, on the branch computer/chat-1') })
    }
    expect(asked()).toEqual([])
    expect(h.hq).toHaveBeenCalledWith('computer_in_use', { runId: 'run-1' }, 'j')
  })

  it.each([['another one', { computer: 'new' }], ['one named', { computer: 'c-2' }], ['other values', { environment: 'Staging' }]])('asks a person for %s', async (_, input) => {
    expect((await start(input)).allow).toBe(false)
    expect(asked()).toEqual(['start_computer'])
  })

  it.each([['it has none', { computerId: null }], ['it is being released', { ...has, state: 'ending' }]])('asks a person when %s', async (_, answer) => {
    h.hq.mockResolvedValue(answer)
    await start()
    expect(asked()).toEqual(['start_computer'])
  })

  it('asks a person when hq does not answer', async () => {
    h.hq.mockRejectedValue(new Error('away'))
    await start()
    expect(asked()).toEqual(['start_computer'])
  })

  it('asks as before about every other tool', async () => {
    context.allowedTools = [{ name: 'release_computer', state: 'ask' }] as never
    await decideToolCall(context, { toolName: 'release_computer', input: { id: 'c-1' } }, {})
    expect(asked()).toEqual(['release_computer'])
    expect(h.hq).not.toHaveBeenCalled()
  })
})
