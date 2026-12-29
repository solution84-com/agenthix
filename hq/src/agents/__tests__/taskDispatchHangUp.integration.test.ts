/**
 * A task being started as its site hangs up at once, through hq's own dispatch and store down to the channel, which alone
 * is stood in for: wherever the connection drops, the task goes back to wait for the site and never fails.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PACKAGE_METHODS, RUNTIME_METHODS } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createProject, createTestTask, createUser } from '../../test/factories'
import { agentWithContent, readyToDispatch } from './dispatchFixtures'
import { stateOf } from './taskRunFixtures'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../storage/workspaceStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../storage/workspaceStore')>()
  return { ...actual, listWorkspacesByOwner: vi.fn().mockResolvedValue([]) }
})

import { siteChannelRegistry } from '../../sites/channel'
import { ChannelRequestFailed } from '../../sites/channel/pendingRequests'
import { TaskRunner } from '../TaskRunner'
import { HELD_FOR_RECONNECT_REASON } from '../taskExecutionReasons'

let seq = 0

/** The site answers every request until this one, at which it hangs up. */
function hangsUpAt(method: string) {
  return vi.spyOn(siteChannelRegistry, 'request').mockImplementation((async (_siteId: string, asked: string) => {
    if (asked === method) throw new ChannelRequestFailed('The site disconnected', 'disconnected')
    if (asked === PACKAGE_METHODS.missing) return { missing: [] }
    throw new Error(`not expected: ${asked}`)
  }) as never)
}

beforeEach(async () => { await readyToDispatch() })
afterEach(() => { vi.restoreAllMocks() })

describe('a site that hangs up at once', () => {
  it.each([PACKAGE_METHODS.missing, RUNTIME_METHODS.runDispatch])('at %s, puts the task back to wait for it', async (method) => {
    const request = hangsUpAt(method)
    const project = await createProject({ name: 'Web App', key: `HANG${++seq}`, slug: `hang-${seq}-${Date.now()}` })
    const person = await createUser()
    await prisma.projectMember.create({ data: { projectId: project.id, userId: person.id } })
    const agent = await agentWithContent()
    const task = await createTestTask({ data: {
      title: 'Fix the bug', projectId: project.id, number: 1, onBehalfOfUserId: person.id, assignedAgentId: agent.id, runState: 'RUN_QUEUED',
    } })

    expect(await new TaskRunner().runTask(task.id, agent)).toEqual({ outcome: 'failed', reason: HELD_FOR_RECONNECT_REASON })
    expect(request).toHaveBeenCalledWith(expect.any(String), method, expect.anything())
    expect(await stateOf(task.id)).toMatchObject({ runState: 'RUN_QUEUED', runStateReason: HELD_FOR_RECONNECT_REASON })
  })
})
