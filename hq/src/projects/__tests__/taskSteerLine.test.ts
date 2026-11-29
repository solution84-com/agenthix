/**
 * What is kept of a steer beside its conversation line: an Activity row of its own per steer (the run in its detail,
 * ids only), and the sender's own last steer of the run, read from the conversation for them alone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  written: [] as unknown[],
  activity: null as null | { detail: unknown },
  activityWhere: [] as unknown[],
  message: null as null | Record<string, unknown>,
}))
vi.mock('wasp/server', () => ({
  prisma: {
    taskActivity: {
      createMany: async (q: { data: unknown[] }) => { h.written.push(...q.data); return { count: q.data.length } },
      findFirst: async (q: { where: unknown }) => { h.activityWhere.push(q.where); return h.activity },
    },
    conversationMessage: { findUnique: async () => h.message },
  },
}))
vi.mock('../../conversations/store/messages', () => ({ toMessageView: (row: { text: string }) => ({ kind: 'TEXT', body: { text: row.text } }) }))

import { recordSteer, yourLastSteer } from '../taskSteerLine'

beforeEach(() => { h.written = []; h.activity = null; h.activityWhere = []; h.message = null })

describe('a steer’s Activity row @SC-2289', () => {
  it('is its own row, naming no run in the column, so a second steer of the same run is never dropped as a repeat', async () => {
    await recordSteer({ taskId: 't1', runId: 'run-7', messageId: 'm1', userId: 'sam', agentId: 'kernel' })
    await recordSteer({ taskId: 't1', runId: 'run-7', messageId: 'm2', userId: 'sam', agentId: 'kernel' })
    expect(h.written).toEqual([
      expect.objectContaining({ taskId: 't1', kind: 'RUN_STEERED', userId: 'sam', runId: null, detail: { runId: 'run-7', messageId: 'm1', agentId: 'kernel' } }),
      expect.objectContaining({ runId: null, detail: { runId: 'run-7', messageId: 'm2', agentId: 'kernel' } }),
    ])
    expect(JSON.stringify(h.written)).not.toContain('Skip')
  })
})

describe('your last steer of the run', () => {
  const at = new Date('2026-11-27T10:42:00Z')
  it('is read for its sender, of this run, from the task’s conversation', async () => {
    h.activity = { detail: { runId: 'run-7', messageId: 'm2' } }
    h.message = { id: 'm2', authorId: 'sam', createdAt: at, text: 'Skip the payment tests', conversation: { taskId: 't1' } }
    expect(await yourLastSteer('t1', 'run-7', 'sam')).toEqual({ at: at.toISOString(), text: 'Skip the payment tests' })
    expect(h.activityWhere[0]).toMatchObject({ taskId: 't1', kind: 'RUN_STEERED', userId: 'sam', detail: { path: ['runId'], equals: 'run-7' } })
  })

  it('is nothing for a message that is not theirs, or not in this task’s conversation, or when they sent none', async () => {
    expect(await yourLastSteer('t1', 'run-7', 'sam')).toBeNull()
    h.activity = { detail: { runId: 'run-7', messageId: 'm2' } }
    h.message = { id: 'm2', authorId: 'mia', createdAt: at, text: 'x', conversation: { taskId: 't1' } }
    expect(await yourLastSteer('t1', 'run-7', 'sam')).toBeNull()
    h.message = { id: 'm2', authorId: 'sam', createdAt: at, text: 'x', conversation: { taskId: 'other' } }
    expect(await yourLastSteer('t1', 'run-7', 'sam')).toBeNull()
  })
})
