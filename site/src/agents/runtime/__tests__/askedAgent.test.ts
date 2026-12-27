/**
 * While an ask to another agent is open, the asking run's work is not done (the unit's agent conversations spec, *The
 * asker does not sit waiting*): it may not state a result, nor move its own task's state, column or type, which would
 * show the work as further on than it is. Refused at the gate, in fixed words, for any agent, bypassed included.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('#db', () => ({ prisma: { toolCallLog: { create: h.create } } }))

import { decideToolCall } from '../toolGate'
import { resetGateRunsForTests } from '../toolGateRuns'
import { RESULT_WHILE_AGENT_ASKED_TEXT, RESULT_WHILE_PERSON_ASKED_TEXT, TASK_MOVE_WHILE_PERSON_ASKED_TEXT, TASK_MOVE_WHILE_AGENT_ASKED_TEXT } from '../askingRun'
import type { RunContext } from '../types'

const context = (over: Partial<RunContext> = {}) => ({
  runId: 'run-1', sessionId: 's-1', cwd: '/projects/shop', riskRules: null, bypassed: true,
  ownTask: { id: 't1', key: 'QR-14' }, askedAgent: true, ...over,
}) as RunContext

const rows = () => h.create.mock.calls.map(c => c[0].data)

beforeEach(() => { h.create.mockReset(); h.create.mockResolvedValue({}); resetGateRunsForTests() })

describe('a run that has asked another agent @SC-2294', () => {
  it('may not state its result', async () => {
    expect(await decideToolCall(context(), { toolName: 'set_result', input: { result: 'Done' } }, {})).toEqual({ allow: false, reason: RESULT_WHILE_AGENT_ASKED_TEXT })
    expect(rows()).toEqual([expect.objectContaining({ blocked: true, blockReason: 'result-while-agent-asked' })])
  })

  it.each([
    ['its state', { taskId: 'QR-14', state: 'DONE' }],
    ['its column', { taskId: 't1', columnId: 'c-done' }],
    ['its type', { taskId: 'QR-14', typeId: 'bug' }],
  ])('may not move its own task: %s', async (_what, input) => {
    expect(await decideToolCall(context(), { toolName: 'update_task', input }, {})).toEqual({ allow: false, reason: TASK_MOVE_WHILE_AGENT_ASKED_TEXT })
  })

  it('may not move its own task among several', async () => {
    const d = await decideToolCall(context(), { toolName: 'change_tasks', input: { taskIds: ['QR-3', 'QR-14'], state: 'DONE' } }, {})
    expect(d.allow).toBe(false)
  })

  it('may still work: change another task, edit its own task’s words, read', async () => {
    for (const [toolName, input] of [
      ['update_task', { taskId: 'QR-3', state: 'DONE' }],
      ['update_task', { taskId: 'QR-14', description: 'More detail' }],
      ['get_task_details', { taskId: 'QR-14' }],
    ] as const) expect((await decideToolCall(context(), { toolName, input }, {})).allow).toBe(true)
  })

  it('a run that has asked no one is not held', async () => {
    expect((await decideToolCall(context({ askedAgent: undefined }), { toolName: 'set_result', input: { result: 'Done' } }, {})).allow).toBe(true)
  })
})

describe('a run that has asked a person a question', () => {
  const asked = () => context({ askedAgent: undefined, askedPerson: true })
  it('may not state its result, nor move its own task, and may go on working', async () => {
    expect(await decideToolCall(asked(), { toolName: 'set_result', input: { result: 'Done' } }, {})).toEqual({ allow: false, reason: RESULT_WHILE_PERSON_ASKED_TEXT })
    expect(await decideToolCall(asked(), { toolName: 'update_task', input: { taskId: 'QR-14', state: 'DONE' } }, {})).toEqual({ allow: false, reason: TASK_MOVE_WHILE_PERSON_ASKED_TEXT })
    expect((await decideToolCall(asked(), { toolName: 'update_task', input: { taskId: 'QR-14', title: 'Clearer' } }, {})).allow).toBe(true)
  })
})
