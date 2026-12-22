/** What a place's list says of a waiting version: what reading the workflow itself says of it, to each reader. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../test/db'
import { conversationOf, createAgent, createProject, createUser, joinProjectAs } from '../../test/factories'
import { getPlaceWorkflows, getWorkflow } from '../queries'

let place: { type: 'project'; id: string }
let admin: { id: string }, member: { id: string }
beforeEach(async () => {
  const project = await createProject()
  place = { type: 'project', id: project.id }
  ;[admin, member] = [await createUser(), await createUser()]
  await joinProjectAs(project.id, admin.id, 'ADMIN')
  await joinProjectAs(project.id, member.id, 'MEMBER')
})
const ctx = (user: { id: string }) => ({ user }) as never
const list = (user: { id: string }) => getPlaceWorkflows({ place }, ctx(user)) as Promise<Awaited<ReturnType<typeof getPlaceWorkflows>>>

async function waiting(name: string, version: Record<string, unknown>) {
  const { id } = await prisma.workflow.create({ data: { placeType: 'project', placeId: place.id, name } })
  await prisma.workflowVersion.create({ data: {
    workflowId: id, number: 1, hash: name.padEnd(64, '0'), definition: { name, description: '', steps: [] }, executorImageDigest: 'sha256:1', ...version,
  } as never })
  return id
}

describe('the workflows waiting in a place @SC-1290 @SC-1291', () => {
  it('come with who proposed each, the reviewer’s level and the change, and its conversation to who may read that alone', async () => {
    const agent = await createAgent()
    const conversation = await conversationOf([admin.id], { title: 'Shipping' })
    await prisma.operation.create({ data: { conversationId: conversation.id, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: 'k', state: 'COMPLETED', title: 't', authorisedById: admin.id, runId: 'run-1' } })
    const ids = [
      await waiting('a', { proposedByAgentId: agent.id, proposedByRunId: 'run-1', reviewLevel: 'HIGH', checkSummary: 'Adds one step.' }),
      await waiting('b', { origin: 'STARTER' }),
      await waiting('c', { origin: 'IMAGE_UPGRADE' }),
    ]
    for (const reader of [admin, member]) {
      const { workflows } = await list(reader)
      expect(workflows.map(w => w.id)).toEqual(ids)
      for (const w of workflows) {
        const [read] = (await getWorkflow({ workflowId: w.id }, ctx(reader)) as Awaited<ReturnType<typeof getWorkflow>>).versions
        const { number, hash, origin, createdAt, proposedByAgentId, reviewLevel, checkSummary, needsApprovalAgain, proposedIn } = read!
        expect(w.waiting).toEqual([{ number, hash, origin, createdAt, proposedByAgentId, reviewLevel, checkSummary, needsApprovalAgain, proposedIn }])
      }
    }
    const inOf = async (reader: { id: string }) => (await list(reader)).workflows[0]!.waiting[0]!.proposedIn
    expect(await inOf(admin)).toEqual({ conversationId: conversation.id, title: 'Shipping' })
    expect(await inOf(member)).toBeNull()
    await expect(list(await createUser())).rejects.toMatchObject({ statusCode: 403 })
  })
})
