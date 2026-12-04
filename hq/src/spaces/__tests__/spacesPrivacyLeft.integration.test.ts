/**
 * A person's own records that point at a project (spaces spec S13): their memories, connections, chats and runs, and
 * the skills proposed for them. While they can see the project each names it as it is called now; once they have left
 * a private project, each says "A project you've left" and carries neither its name nor its key, renamed or not.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SITE_PROTOCOL_VERSION } from '@agenthix/core'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../test/db'
import { createAgent, createProject, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'
import * as siteStore from '../../test/fakes/siteRuntimeStore'
import { storeContent } from '../../assets/content'
import { as } from './spacesProofEntries'
import { getMemory, getMemoryChoices } from '../../memory/screen/queries'
import { getMyConnections } from '../../connections/operations'
import { getRunDetail, getRunPage } from '../../runs/queries'
import { resolveSessionLocationDisplay } from '../../sessions/sessionLocationDisplay'
import { viewProposal } from '../../assets/proposals/view'
import { LEFT_PROJECT_NAME } from '../../projects/namesSeen'

const SITE = 'site-1'

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite({ siteId: SITE, protocolVersion: SITE_PROTOCOL_VERSION })
})

/** Mo, in a private project, with a memory, a connection, a chat and its run, and a skill proposed for Mo there. */
async function mosRecords() {
  await prisma.org.create({ data: { name: 'Fernhill', vision: '', mission: '' } })
  const mo = await createUserWithRole('MEMBER', { displayName: 'Mo' })
  const agent = await createAgent({ name: 'Ledger', handle: 'ledger' })
  const project = await createProject({ name: 'Payroll review', key: 'PAYR', accessLevel: 'PRIVATE' })
  await joinProjectAs(project.id, mo.id, 'ADMIN')
  await prisma.memoryItem.create({ data: { scopeKey: `person:${mo.id}/agent:*/place:project:${project.id}`, userId: mo.id, placeType: 'project', placeId: project.id, key: 'payday', title: 'Payday', body: 'The 25th', kind: 'FACT', savedInPlaceType: 'project', savedInPlaceId: project.id } })
  await prisma.personConnection.create({ data: { userId: mo.id, name: 'Laptop', tokenHash: `hash-${mo.id}`, tokenPrefix: 'ahx_', allProjects: false, projectIds: [project.id], expiresAt: new Date(Date.now() + 86_400_000) } })
  const session = await prisma.agentSession.create({ data: { userId: mo.id, agentId: agent.id, sessionType: 'chat', title: 'Payroll chat', status: 'ACTIVE', primaryOwnerType: 'project', primaryOwnerId: project.id } })
  siteStore.addRun(SITE, { id: 'chat-run', sessionId: session.id, agentId: agent.id, taskId: null, startedAt: new Date().toISOString(), createdAt: new Date().toISOString() })
  const digest = await storeContent([{ path: 'SKILL.md', content: Buffer.from('---\nname: payroll\n---\nPay people.') }], prisma)
  const proposal = await prisma.proposal.create({ data: { kind: 'SKILL', aim: 'PROJECT', placeId: project.id, name: 'payroll', description: 'Pay people.', digest, forUserId: mo.id } })
  return { mo, project, session, proposal }
}

/** Every place one of Mo's records names a project, as Mo reads it. */
async function asMoReads(r: Awaited<ReturnType<typeof mosRecords>>) {
  const me = as(r.mo)
  return {
    memory: await getMemory({} as never, me),
    choices: await getMemoryChoices(undefined as never, me),
    connections: await getMyConnections(undefined as never, me),
    run: await getRunDetail({ runId: 'chat-run', sessionId: r.session.id }, me),
    runPage: await getRunPage({ runId: 'chat-run', sessionId: r.session.id }, me),
    location: await resolveSessionLocationDisplay(r.session, r.mo.id),
    proposal: (await viewProposal(prisma, r.mo.id, r.proposal.id)).placeName,
  }
}

describe("a person's own records name a project only while they can see it (S13) @SC-2300", () => {
  it('name it while they are in it', async () => {
    const r = await mosRecords()
    const read = await asMoReads(r)
    expect(read.memory[0]!.place).toMatchObject({ name: 'Payroll review' })
    expect(read.choices.places).toEqual([expect.objectContaining({ name: 'Payroll review' })])
    expect(read.connections.connections[0]!.projects).toEqual([{ id: r.project.id, name: 'Payroll review' }])
    expect(read.run!.place).toEqual({ name: 'Payroll review', projectKey: 'PAYR' })
    expect(read.location).toMatchObject({ ownerName: 'Payroll review', href: '/projects/PAYR' })
    expect(read.proposal).toBe('Payroll review')
  })

  it("say a project they've left, with neither its name nor its key, after they leave it and it is renamed", async () => {
    const r = await mosRecords()
    await prisma.projectMember.deleteMany({ where: { projectId: r.project.id, userId: r.mo.id } })
    await prisma.project.update({ where: { id: r.project.id }, data: { name: 'Payroll 2027', key: 'PAYX' } })
    const read = await asMoReads(r)

    expect.soft(read.memory[0]!.place).toMatchObject({ name: LEFT_PROJECT_NAME })
    expect.soft(read.memory[0]!.savedIn).toMatchObject({ name: LEFT_PROJECT_NAME })
    expect.soft(read.choices.places).toEqual([expect.objectContaining({ name: LEFT_PROJECT_NAME })])
    expect.soft(read.connections.connections[0]!.projects).toEqual([{ id: r.project.id, name: LEFT_PROJECT_NAME }])
    expect.soft(read.run!.place).toEqual({ name: LEFT_PROJECT_NAME, projectKey: null })
    expect.soft(read.location).toMatchObject({ ownerName: LEFT_PROJECT_NAME, href: null })
    expect.soft(read.proposal).toBe(LEFT_PROJECT_NAME)
    const all = JSON.stringify(read)
    for (const named of ['Payroll review', 'Payroll 2027', 'PAYR', 'PAYX']) expect(all).not.toContain(named)
  })
})
