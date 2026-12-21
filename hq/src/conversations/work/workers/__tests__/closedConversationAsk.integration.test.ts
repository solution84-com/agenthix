/**
 * A worker's run that asks for approval after its conversation closed (conversation layer spec, Lifecycle contracts,
 * Conversation), against the real test database and the real mailbox: nobody can answer there, so the request is
 * declined on arrival on its site, as closing declines what waits, and the operation is not left waiting.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../../test/db'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../../agents/dispatchService', () => import('../../../../test/fakes/dispatchService'))
vi.mock('../../../../sessions/siteRuntimeStore', () => import('../../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../coordinator/scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../coordinator/scheduler')>()),
  scheduleConversation: vi.fn(),
}))

import type { RunStatusEvent } from '@agenthix/core'
import * as siteStore from '../../../../test/fakes/siteRuntimeStore'
import { CLOSED_NOTE } from '../../../closing'
import { createStartWorkTool } from '../startWork'
import { pump } from '../queue'
import { handleWorkerRunStatus } from '../runEvents'
import { NEVER_ABORTED, world, type World } from './workerFixtures'

let w: World
const tool = createStartWorkTool({ moveOn: () => {} })
const REQUEST = { tools: [{ name: 'Bash' }], bashPatterns: [{ pattern: 'npm run bench' }] }

beforeEach(async () => {
  vi.clearAllMocks()
  w = await world()
})

describe('a request that arrives in a closed conversation @SC-964', () => {
  it('is declined on its site at once, and the operation is not left waiting', async () => {
    const outcome = await tool.run(w.capability, { boundary: w.project.key, title: 'Profile it', brief: 'Profile it' }, NEVER_ABORTED)
    if (outcome.status !== 'accepted') throw new Error('not admitted')
    const op = await prisma.operation.findUniqueOrThrow({ where: { id: outcome.operationId } })
    await pump(op.workerSessionId!)
    await prisma.conversation.update({ where: { id: w.conversation.id }, data: { status: 'CLOSED', closedReason: 'LEFT_PROJECT' } })
    siteStore.addRun('site-1', {
      id: 'run-1', sessionId: op.workerSessionId!, status: 'COMPLETED', outputText: 'I need to run the benchmark.',
      manifestStatus: 'PENDING_APPROVAL', pendingManifest: REQUEST,
    })
    const asks: RunStatusEvent = {
      runId: 'run-1', sessionId: 's', taskId: null, agentId: w.agent.id, agentHandle: 'dev', status: 'COMPLETED', error: null,
      sessionPatch: null, manifestPending: { runId: 'run-1', summary: null, pendingManifest: REQUEST },
    }

    await handleWorkerRunStatus(asks, 'site-1', id => pump(id!))

    expect(siteStore.rejectRun).toHaveBeenCalledWith('site-1', 'run-1', CLOSED_NOTE, w.person.id)
    expect((await prisma.operation.findUniqueOrThrow({ where: { id: op.id } })).state).not.toBe('WAITING_FOR_APPROVAL')
    expect(await prisma.notification.count({ where: { userId: w.person.id, type: { contains: 'approval' } } })).toBe(0)
  })
})
