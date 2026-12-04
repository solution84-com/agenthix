/**
 * A queued brief starts as a run for the person who sent it only if they may still work in the brief's project when
 * it is dispatched (adr-0102; spaces spec S18), against the real test database. A sender made a Viewer or taken out
 * of the project while their brief waited, or a project closed meanwhile: the brief fails with why, and the next one
 * in the queue starts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../../test/db'
import { createUserWithRole } from '../../../../test/factories'
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../../agents/dispatchService', () => import('../../../../test/fakes/dispatchService'))
vi.mock('../../../../sessions/siteRuntimeStore', () => import('../../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../coordinator/mailbox', async () => {
  const { spyMailbox } = await import('./workerFixtures')
  const { createSettleOperation } = await import('../../settle')
  const mailbox = spyMailbox()
  return { mailbox, settleOperation: createSettleOperation(() => mailbox) }
})

import * as dispatch from '../../../../test/fakes/dispatchService'
import { createStartWorkTool } from '../startWork'
import { pump } from '../queue'
import { NEVER_ABORTED, world, type World } from './workerFixtures'

let w: World
const tool = createStartWorkTool({ moveOn: () => {} })

beforeEach(async () => {
  vi.clearAllMocks()
  dispatch.reset()
  w = await world()
})

async function brief(text: string) {
  const outcome = await tool.run(w.capability, { boundary: w.project.key, title: text, brief: text }, NEVER_ABORTED)
  if (outcome.status !== 'accepted') throw new Error(`not admitted: ${JSON.stringify(outcome)}`)
  return prisma.operation.findUniqueOrThrow({ where: { id: outcome.operationId } })
}
const opOf = (id: string) => prisma.operation.findUniqueOrThrow({ where: { id }, select: { state: true, error: true } })
const membership = { projectId_userId: () => ({ projectId: w.project.id, userId: w.person.id }) }

describe("a queued brief re-checks its sender's standing when it is dispatched", () => {
  it('a sender who works in the project: the brief runs', async () => {
    const op = await brief('Check the README')
    await pump(op.workerSessionId!)
    expect(dispatch.dispatchedChatRuns.map(r => r.inputText)).toEqual(['Check the README'])
    expect((await opOf(op.id)).state).toBe('RUNNING')
  })

  it.each([
    ['made a Viewer', () => prisma.projectMember.update({ where: { projectId_userId: membership.projectId_userId() }, data: { role: 'VIEWER' } })],
    ['taken out of the project', () => prisma.projectMember.delete({ where: { projectId_userId: membership.projectId_userId() } })],
    ['whose project was closed', () => prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })],
  ])('a sender %s while it waited: it fails with why and starts nothing', async (_what, change) => {
    const op = await brief('Check the README')
    await change()
    await pump(op.workerSessionId!)
    expect(dispatch.dispatchChatRun).not.toHaveBeenCalled()
    expect(await opOf(op.id)).toMatchObject({ state: 'FAILED', error: expect.stringContaining('Shop') })
  })

  it('the next brief in the queue starts when one is refused', async () => {
    const first = await brief('First')
    const second = await brief('Second')
    await pump(first.workerSessionId!)
    await prisma.operation.update({ where: { id: second.id }, data: { authorisedById: (await createUserWithRole('MEMBER')).id } })
    await prisma.operation.update({ where: { id: first.id }, data: { state: 'COMPLETED' } })
    const third = await brief('Third')
    await pump(first.workerSessionId!)
    expect((await opOf(second.id)).state).toBe('FAILED')
    expect((await opOf(third.id)).state).toBe('RUNNING')
    expect(dispatch.dispatchedChatRuns.map(r => r.inputText)).toEqual(['First', 'Third'])
  })
})
