/** The server's "needs you" is the Tasks tool's: the same answer for every combination of the fields it reads. */
import { describe, it, expect } from 'vitest'
import { needsPerson } from '@agenthix/ui/tasks'
import { needsPersonReason } from '@agenthix/core'
import { toToolTask } from '../pages/toolTaskRows'
import { executionFactsOf } from '../executionState'
import { needsYou } from '../needsYou'
import { LOST_ACCESS_REASON, NO_AGENT_REASON } from '../../agents/taskExecutionReasons'

const STATES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE']
const RUN_STATES = ['RUN_NONE', 'RUN_QUEUED', 'RUN_ACTIVE', 'RUN_BLOCKED', 'RUN_FAILED']
const REASONS = [null, NO_AGENT_REASON, LOST_ACCESS_REASON, 'something else']
const AGENTS = [null, 'agent-1']
const PROJECT = { id: 'p', key: 'P', name: 'P' }
const ROW = { id: 't', number: 1, title: 't', priority: 'MEDIUM', assignedAgent: null, result: null, createdAt: '2026-01-01T00:00:00Z' }

describe('needsYou agrees with the Tasks tool @SC-1799', () => {
  for (const state of STATES) for (const runState of RUN_STATES) for (const runStateReason of REASONS) for (const assignedAgentId of AGENTS) for (const admin of [false, true]) {
    it(`${state} ${runState} ${runStateReason ?? '-'} ${assignedAgentId ?? 'no agent'}${admin ? ' to an admin' : ''}`, () => {
      const row = { state, runState, runStateReason, assignedAgentId }
      expect(needsYou(row, admin)).toBe(needsPerson(toToolTask({ ...row, ...ROW }, PROJECT), admin))
    })
  }
})

describe("needsYou agrees with core's rule @SC-1799", () => {
  for (const state of ['TODO', 'DONE'] as const) for (const runStateReason of [null, LOST_ACCESS_REASON]) for (const admin of [false, true]) {
    it(`${state} RUN_BLOCKED ${runStateReason ?? '-'}${admin ? ' to an admin' : ''}`, () => {
      const row = { state, runState: 'RUN_BLOCKED' as const, runStateReason, assignedAgentId: 'agent-1' }
      const core = needsPersonReason({ kind: 'task', taskState: state, ...executionFactsOf('RUN_BLOCKED', runStateReason) }, admin) !== null
      expect(needsYou(row, admin)).toBe(core)
    })
  }
})
