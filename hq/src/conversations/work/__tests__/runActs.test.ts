/**
 * Someone else's run (collaboration security rule 11): every stop, approval and denial of a task's run is recorded in
 * the task's conversation under the person who did it, whichever screen it was done from; and who may stop work in a
 * conversation is exactly the spec's list. Against the real database: `someoneElsesRun.integration.test.ts`.
 */
import { describe, expect, it, vi } from 'vitest'

// Only hq's server is replaced: in the shared test process a partial mock of a module would reach other files.
vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { mayStopOthersWorkerIn, recordRunAct, runActLine, stopRefusal, WORK_NOT_HERE, type ActedOnWork, type RunActDeps } from '../runActs'

function deps(over: Partial<RunActDeps> = {}) {
  const written: Array<{ conversationId: string; text: string; by: string; act: string }> = []
  const d: RunActDeps = {
    threadOf: async () => ({ id: 'thread' }),
    answeredInThread: async () => false,
    write: async (conversationId, input, text) => { written.push({ conversationId, text, by: input.byUserId, act: input.act }) },
    ...over,
  }
  return { d, written }
}

const act = (over: Partial<Parameters<typeof recordRunAct>[0]> = {}) => ({ taskId: 't1', runId: 'r1', act: 'stopped' as const, byUserId: 'sam', ...over })

describe('the record of an act on a task’s run', () => {
  it('is written in the task’s conversation, under the person who did it', async () => {
    const { d, written } = deps()
    for (const a of ['stopped', 'approved', 'denied'] as const) await recordRunAct(act({ act: a }), d)
    expect(written).toEqual([
      { conversationId: 'thread', text: 'The run was stopped.', by: 'sam', act: 'stopped' },
      { conversationId: 'thread', text: "The run's request was approved.", by: 'sam', act: 'approved' },
      { conversationId: 'thread', text: "The run's request was denied.", by: 'sam', act: 'denied' },
    ])
  })

  it('holds no name in its words, so erasing the person leaves none behind', () => {
    for (const act of ['stopped', 'approved', 'denied'] as const) expect(runActLine(act)).not.toMatch(/Sam/)
  })

  it('is not written where the task has no conversation, or it is closed', async () => {
    const { d, written } = deps({ threadOf: async () => null })
    expect(await recordRunAct(act(), d)).toBe(false)
    expect(written).toEqual([])
  })

  it('is not written twice for an answer given on the conversation’s own card, which is already their message there', async () => {
    const { d, written } = deps({ answeredInThread: async () => true })
    expect(await recordRunAct(act({ act: 'approved' }), d)).toBe(false)
    expect(await recordRunAct(act({ act: 'stopped' }), d)).toBe(true)
    expect(written.map(w => w.act)).toEqual(['stopped'])
  })

  it('never throws: the act has happened', async () => {
    const { d } = deps({ write: async () => { throw new Error('down') } })
    await expect(recordRunAct(act(), d)).resolves.toBe(false)
  })
})

describe('who may stop work in a conversation', () => {
  const work = (over: Partial<ActedOnWork> = {}): ActedOnWork => ({ kind: 'WORKER', authorisedById: 'mia', sourcePlaces: [], channelId: null, ...over })

  it('in a task’s conversation, anyone who may speak there (a task’s run is the project’s)', () => {
    expect(stopRefusal('TASK', null, false, 'sam')).toBeNull()
  })

  it('their own work, always', () => {
    expect(stopRefusal('PROJECT', work({ kind: 'TOOL', authorisedById: 'sam' }), true, 'sam')).toBeNull()
  })

  it('a conversation’s worker for someone else, by a member who can read the channel it works in', () => {
    expect(stopRefusal('PROJECT', work(), true, 'sam')).toBeNull()
  })

  it('never a worker in a channel they cannot read: told it is not there', () => {
    expect(stopRefusal('PROJECT', work(), false, 'sam')).toEqual({ status: 404, message: WORK_NOT_HERE })
    expect(stopRefusal('PERSON', null, false, 'sam')).toEqual({ status: 404, message: WORK_NOT_HERE })
  })

  it('never someone else’s own call or task: that stays theirs', () => {
    expect(stopRefusal('PROJECT', work({ kind: 'TOOL' }), true, 'sam')?.status).toBe(403)
    expect(stopRefusal('PROJECT', work({ kind: 'TASK' }), true, 'sam')?.status).toBe(403)
  })
})

describe('stopping someone else’s worker needs the right to work where it works', () => {
  const works = async (projectId: string, userId: string) => projectId === 'storefront' && userId === 'mia'

  it('a Member or Admin of its project may', async () => {
    expect(await mayStopOthersWorkerIn({ boundaryType: 'project', boundaryId: 'storefront' }, 'mia', works)).toBe(true)
  })

  it('a Viewer of its project may not, though they read it', async () => {
    expect(await mayStopOthersWorkerIn({ boundaryType: 'project', boundaryId: 'payments' }, 'mia', works)).toBe(false)
  })

  it('never a worker in someone’s own space, nor one that names no place', async () => {
    expect(await mayStopOthersWorkerIn({ boundaryType: 'user', boundaryId: 'sam' }, 'mia', works)).toBe(false)
    expect(await mayStopOthersWorkerIn({ boundaryType: null, boundaryId: null }, 'mia', works)).toBe(false)
  })
})
