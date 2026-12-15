/**
 * Someone else's run, against the real test database (collaboration, someone else's run; security rule 11): an act
 * on a task's run is recorded in the task's conversation under the person who did it, and in a conversation, Stop
 * reaches someone else's worker only for a member who can read the channel it works in; anyone else's own work stays
 * theirs. A stop is asked of the work's owner, which is replaced here: what is tested is who gets that far.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../test/db'
import { addMember, createConversation, createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
const stops = vi.hoisted(() => [] as Array<[string, string, string]>)
vi.mock('../toolCalls/stop', () => ({
  stopOperation: async (conversationId: string, operationId: string, byUserId: string) => { stops.push([conversationId, operationId, byUserId]); return { stopped: true } },
}))

import { recordRunAct } from '../runActs'
import { cancelConversationOperation } from '../answerAndStop'
import { openJson } from '../../sealing'

const ctx = (user: { id: string }) => ({ user })

async function operation(conversationId: string, kind: 'WORKER' | 'TOOL', authorisedById: string, over: Record<string, unknown> = {}) {
  return prisma.operation.create({
    data: {
      conversationId, kind, mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `op-${Math.random()}`,
      state: 'RUNNING', title: 'sealed', authorisedById, ...over,
    } as any,
  })
}

beforeEach(() => { stops.length = 0 })

describe('an act on a task’s run, recorded in the task’s conversation @SC-2289', () => {
  it('names the person who did it, once per act and run', async () => {
    const sam = await createUserWithRole('MEMBER')
    const project = await createProject({ name: 'Storefront' })
    await joinProjectAs(project.id, sam.id)
    const task = await createTestTask({ data: { projectId: project.id, title: 'QR-12', number: 12, onBehalfOfUserId: sam.id } })
    const thread = await createConversation({ openedById: sam.id, home: 'TASK', taskId: task.id, projectId: project.id, agentId: null })

    expect(await recordRunAct({ taskId: task.id, runId: 'r1', act: 'stopped', byUserId: sam.id })).toBe(true)
    expect(await recordRunAct({ taskId: task.id, runId: 'r1', act: 'stopped', byUserId: sam.id })).toBe(true)
    const lines = await prisma.conversationMessage.findMany({ where: { conversationId: thread.id, kind: 'NOTICE' } })
    expect(lines).toHaveLength(1)
    const body = openJson<{ text: string; runAct: { act: string; byUserId: string; runId: string } }>(lines[0]!.body)
    expect(body.runAct).toMatchObject({ act: 'stopped', byUserId: sam.id, runId: 'r1' })
    // Named by id only: the stored words hold no name, so erasing Sam leaves none behind.
    expect(body.text).toBe('The run was stopped.')
  })

  it('is not written where the task has no conversation, or a closed one', async () => {
    const sam = await createUserWithRole('MEMBER')
    const project = await createProject({ name: 'Storefront' })
    const none = await createTestTask({ data: { projectId: project.id, title: 'none', number: 1, onBehalfOfUserId: sam.id } })
    const closed = await createTestTask({ data: { projectId: project.id, title: 'closed', number: 2, onBehalfOfUserId: sam.id } })
    await createConversation({ openedById: sam.id, home: 'TASK', taskId: closed.id, projectId: project.id, agentId: null, status: 'CLOSED' })
    expect(await recordRunAct({ taskId: none.id, runId: 'r1', act: 'approved', byUserId: sam.id })).toBe(false)
    expect(await recordRunAct({ taskId: closed.id, runId: 'r2', act: 'denied', byUserId: sam.id })).toBe(false)
  })
})

describe('Stop in a conversation, on someone else’s work', () => {
  async function shared() {
    const sam = await createUserWithRole('MEMBER')
    const mia = await createUserWithRole('MEMBER')
    const storefront = await createProject({ name: 'Storefront' })
    const payments = await createProject({ name: 'Payments' })
    await joinProjectAs(storefront.id, sam.id)
    await joinProjectAs(storefront.id, mia.id)
    await joinProjectAs(payments.id, sam.id)
    const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
    await addMember(conversation.id, mia.id)
    return { sam, mia, storefront, payments, conversation }
  }

  it('a member who can read the channel a worker works in stops it, recorded under them beside it @SC-2290', async () => {
    const { sam, mia, storefront, conversation } = await shared()
    const op = await operation(conversation.id, 'WORKER', sam.id, { sourcePlaces: [`project:${storefront.id}`], boundaryType: 'project', boundaryId: storefront.id })
    await cancelConversationOperation({ conversationId: conversation.id, operationId: op.id }, ctx(mia))
    expect(stops).toEqual([[conversation.id, op.id, mia.id]])
    const line = await prisma.conversationMessage.findFirstOrThrow({ where: { conversationId: conversation.id, kind: 'NOTICE', operationId: op.id } })
    const stopBody = openJson<{ text: string; runAct: { byUserId: string } }>(line.body)
    expect(stopBody.runAct.byUserId).toBe(mia.id)
    expect(stopBody.text).toBe('This work was stopped.')
    expect(line.sourcePlaces).toEqual([`project:${storefront.id}`])
  })

  it("who may not work in the place a worker works in does not stop it: its Viewer, to whom it isn't there, and a member once it is closed @SC-2290", async () => {
    const { sam, mia, payments, conversation } = await shared()
    await joinProjectAs(payments.id, mia.id, 'VIEWER')
    const op = await operation(conversation.id, 'WORKER', sam.id, { sourcePlaces: [`project:${payments.id}`], boundaryType: 'project', boundaryId: payments.id })
    await expect(cancelConversationOperation({ conversationId: conversation.id, operationId: op.id }, ctx(mia))).rejects.toMatchObject({ statusCode: 404 })
    await prisma.projectMember.updateMany({ where: { projectId: payments.id, userId: mia.id }, data: { role: 'MEMBER' } })
    await prisma.project.update({ where: { id: payments.id }, data: { closedAt: new Date() } })
    await expect(cancelConversationOperation({ conversationId: conversation.id, operationId: op.id }, ctx(mia))).rejects.toMatchObject({ statusCode: 403 })
    expect(stops).toEqual([])
  })

  it('a worker in a channel they cannot read is not there for them @SC-2290', async () => {
    const { sam, mia, payments, conversation } = await shared()
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `project:${payments.id}` } })
    const op = await operation(conversation.id, 'WORKER', sam.id, { sourcePlaces: [`project:${payments.id}`], channelId: channel.id })
    await expect(cancelConversationOperation({ conversationId: conversation.id, operationId: op.id }, ctx(mia))).rejects.toMatchObject({ statusCode: 404 })
    expect(stops).toEqual([])
  })

  it('someone else’s own call stays theirs', async () => {
    const { sam, mia, storefront, conversation } = await shared()
    const op = await operation(conversation.id, 'TOOL', sam.id, { sourcePlaces: [`project:${storefront.id}`] })
    await expect(cancelConversationOperation({ conversationId: conversation.id, operationId: op.id }, ctx(mia))).rejects.toMatchObject({ statusCode: 403 })
    expect(stops).toEqual([])
  })
})
