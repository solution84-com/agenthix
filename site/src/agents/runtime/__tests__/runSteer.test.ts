/**
 * `run.steer` on the site (runSteer.ts): the site's own checks whatever hq decided (a task's run, the Claude
 * harness, a run going here now), nothing written to the run's transcript, and a repeat of the same steer not pushed
 * twice.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  agentRun: { findUnique: vi.fn() },
  transcriptEntry: { create: vi.fn() },
}))
vi.mock('#db', () => ({ prisma: db }))

import { steerRun, type RunSteerDeps } from '../runSteer'
import type { ClaudeProcess } from '../claude/claudeProcess'

const params = (steerId = '11111111-2222-4333-8444-555555555555') => ({ runId: 'run-1', steerId, text: 'Skip the payment tests', byUserId: 'user-sam' })
const row = (over: Record<string, unknown> = {}) => ({
  status: 'RUNNING', taskId: 'task-1', sessionId: 'session-1', session: { runtime: 'claude-sdk', sessionType: 'task' }, ...over,
})

function deps(process: Partial<ClaudeProcess> | undefined, goingHere = true): RunSteerDeps & { steer: ReturnType<typeof vi.fn> } {
  const steer = vi.fn((process?.steer as never) ?? (() => true))
  return {
    steer,
    goingHere: () => goingHere,
    processFor: () => (process ? ({ answeredRun: () => false, ...process, steer } as unknown as ClaudeProcess) : undefined),
  }
}

describe('run.steer on the site @SC-2289', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.transcriptEntry.create.mockResolvedValue({})
  })

  it('delivers into the run going here, once, writing no transcript line', async () => {
    db.agentRun.findUnique.mockResolvedValue(row())
    const d = deps({})
    const p = params('aaaaaaaa-2222-4333-8444-555555555555')
    expect(await steerRun(p, d)).toEqual({ delivered: true })
    expect(d.steer).toHaveBeenCalledWith('run-1', 'Skip the payment tests', p.steerId)
    expect(db.transcriptEntry.create).not.toHaveBeenCalled()
    // Sent again by hq: the same answer, nothing pushed or kept twice.
    expect(await steerRun(p, d)).toEqual({ delivered: true })
    expect(d.steer).toHaveBeenCalledTimes(1)
  })

  it("never steers a conversation's reply or worker", async () => {
    db.agentRun.findUnique.mockResolvedValue(row({ taskId: null, session: { runtime: 'claude-sdk', sessionType: 'chat' } }))
    const d = deps({})
    expect(await steerRun(params(), d)).toEqual({ delivered: false, reason: 'notTask' })
    expect(d.steer).not.toHaveBeenCalled()
  })

  it('refuses an OpenCode run, which takes no message while it works', async () => {
    db.agentRun.findUnique.mockResolvedValue(row({ session: { runtime: 'opencode', sessionType: 'task' } }))
    const d = deps({})
    expect(await steerRun(params(), d)).toEqual({ delivered: false, reason: 'harness' })
    expect(d.steer).not.toHaveBeenCalled()
  })

  it('answers ended for a run that ended, is unknown, or is not going in this site process, and keeps nothing', async () => {
    db.agentRun.findUnique.mockResolvedValueOnce(row({ status: 'COMPLETED' }))
    expect(await steerRun(params(), deps({}))).toEqual({ delivered: false, reason: 'ended' })
    db.agentRun.findUnique.mockResolvedValueOnce(null)
    expect(await steerRun(params(), deps({}))).toEqual({ delivered: false, reason: 'ended' })
    db.agentRun.findUnique.mockResolvedValueOnce(row())
    expect(await steerRun(params(), deps({}, false))).toEqual({ delivered: false, reason: 'ended' })
    // Its turn already had its result: the run is ending.
    db.agentRun.findUnique.mockResolvedValueOnce(row())
    expect(await steerRun(params(), deps({ steer: () => false, answeredRun: () => true }))).toEqual({ delivered: false, reason: 'ended' })
    expect(db.transcriptEntry.create).not.toHaveBeenCalled()
  })

  it('answers starting for a run going here whose harness has not taken its turn yet', async () => {
    db.agentRun.findUnique.mockResolvedValueOnce(row())
    expect(await steerRun(params(), deps(undefined))).toEqual({ delivered: false, reason: 'starting' })
    db.agentRun.findUnique.mockResolvedValueOnce(row({ status: 'PENDING' }))
    expect(await steerRun(params(), deps({ steer: () => false }))).toEqual({ delivered: false, reason: 'starting' })
    expect(db.transcriptEntry.create).not.toHaveBeenCalled()
  })
})
