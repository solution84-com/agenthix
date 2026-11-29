/**
 * A conversation's places against the real test database (agent knowledge spec, part 4; adr-0152, adr-0207): a
 * conversation keeps no list of places to add to. Its header's list names its own place and nothing addable; adding
 * and removing are refused and write nothing; a place a person added before is read as a place already used, never
 * removed, and reaches only someone who can open it now; work is admitted in any place the asker and the agent share,
 * and a task's thread reaches its task's project only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createConversation, createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { turnCapability } from '../../server/controlplane/__tests__/turnFixtures'
import { turnPlaces } from '../../server/controlplane/knowledgeReach'
import { admitToBoundary, notInConversation, personalBoundary } from '../work/boundaries'
import { PLACES_ARE_ASKED_FOR, addConversationPlace, getConversationPlaces, removeConversationPlace } from '../placesOperations'

let person: { id: string }
let agent: { id: string }
let shop: { id: string; key: string; name: string; slug: string | null }
let conversation: { id: string }

const ctx = (user: { id: string }) => ({ user })
const project = (p: { id: string }) => ({ kind: 'project' as const, projectId: p.id })
/** A row as *Add place…* wrote it before places were asked for. */
const addedBefore = (conversationId: string, projectId: string, addedById: string) =>
  prisma.conversationPlace.create({ data: { conversationId, placeKind: 'PROJECT', projectId, addedById } })

beforeEach(async () => {
  person = await createUserWithRole('MEMBER')
  agent = await createAgent({ name: 'Kernel' })
  shop = await createProject({ name: 'Shop', slug: 'shop' })
  await joinProjectAs(shop.id, person.id, 'MEMBER')
  await prisma.projectAgent.create({ data: { projectId: shop.id, agentId: agent.id } })
  conversation = await createConversation({ openedById: person.id, agentId: agent.id })
})

describe("a conversation's places, listed (deprecated) @SC-1435", () => {
  it('name its own place, and nothing to add', async () => {
    await createProject({ name: 'Finance', slug: 'finance' })
    const places = await getConversationPlaces({ conversationId: conversation.id }, ctx(person))
    expect(places.own).toEqual({ kind: 'user', name: 'Your space', level: 'personal' })
    expect(places.added).toEqual([])
    expect(places.addable).toEqual([])
  })

  it('name a place added before, for someone who can open it', async () => {
    await addedBefore(conversation.id, shop.id, person.id)
    const places = await getConversationPlaces({ conversationId: conversation.id }, ctx(person))
    expect(places.added).toEqual([expect.objectContaining({ kind: 'project', projectId: shop.id, name: 'Shop', addedBy: expect.objectContaining({ id: person.id }) })])
    expect(places.addable).toEqual([])
  })
})

describe('adding and removing are refused @SC-1436', () => {
  it('refuse adding any place, and write nothing', async () => {
    await expect(addConversationPlace({ conversationId: conversation.id, place: project(shop) }, ctx(person))).rejects.toMatchObject({ statusCode: 409, message: PLACES_ARE_ASKED_FOR })
    await expect(addConversationPlace({ conversationId: conversation.id, place: { kind: 'user' } }, ctx(person))).rejects.toMatchObject({ statusCode: 409 })
    expect(await prisma.conversationPlace.count()).toBe(0)
  })

  it('refuse removing a place added before, and keep its row', async () => {
    await addedBefore(conversation.id, shop.id, person.id)
    await expect(removeConversationPlace({ conversationId: conversation.id, place: project(shop) }, ctx(person))).rejects.toMatchObject({ statusCode: 409, message: PLACES_ARE_ASKED_FOR })
    expect(await prisma.conversationPlace.count({ where: { conversationId: conversation.id } })).toBe(1)
  })
})

describe('a place added before, once its person loses it @SC-1437', () => {
  it('keeps its row, and reaches nothing for them: not the knowledge reach, not the list', async () => {
    await addedBefore(conversation.id, shop.id, person.id)
    await prisma.projectMember.deleteMany({ where: { projectId: shop.id, userId: person.id } })
    const turn = turnCapability({ conversationId: conversation.id, agentId: agent.id, actingUserId: person.id })
    expect((await turnPlaces(turn)).map(p => p.level)).toEqual(['personal'])
    expect((await getConversationPlaces({ conversationId: conversation.id }, ctx(person))).added).toEqual([])
    expect(await prisma.conversationPlace.count({ where: { conversationId: conversation.id } })).toBe(1)
  })
})

describe("the lead's reach and its admission of work @SC-1410 @SC-1442", () => {
  const turn = () => turnCapability({ conversationId: conversation.id, agentId: agent.id, actingUserId: person.id })

  it('reaches the own place first, then a place added before that the person can open', async () => {
    expect((await turnPlaces(turn())).map(p => p.level)).toEqual(['personal'])
    await addedBefore(conversation.id, shop.id, person.id)
    expect(await turnPlaces(turn())).toEqual([
      { level: 'personal', owner: { ownerType: 'user', ownerId: person.id } },
      { level: 'shop', owner: { ownerType: 'project', ownerId: shop.id } },
    ])
  })

  it('admits work in any place the person and the agent share, with nothing added', async () => {
    const asBoundary = { key: shop.key, type: 'project' as const, id: shop.id, name: shop.name }
    expect(await admitToBoundary({ personId: person.id, agentId: agent.id, boundary: asBoundary, tool: 'start_work', conversationId: conversation.id })).toEqual({ ok: true })
    expect(await admitToBoundary({ personId: person.id, agentId: agent.id, boundary: personalBoundary(person.id), tool: 'start_work', conversationId: conversation.id })).toEqual({ ok: true })
  })

  it("keeps a task's thread to its task's project", async () => {
    const other = await createProject({ name: 'Other', slug: 'other' })
    await joinProjectAs(other.id, person.id, 'MEMBER')
    await prisma.projectAgent.create({ data: { projectId: other.id, agentId: agent.id } })
    const task = await createTestTask({ data: { title: 'Release', number: 1, projectId: shop.id, onBehalfOfUserId: person.id, assignedAgentId: agent.id } })
    const thread = await createConversation({ openedById: person.id, agentId: agent.id, home: 'TASK', projectId: shop.id, taskId: task.id })
    const asOther = { key: other.key, type: 'project' as const, id: other.id, name: other.name }
    expect(await admitToBoundary({ personId: person.id, agentId: agent.id, boundary: asOther, tool: 'start_work', conversationId: thread.id })).toEqual({ ok: false, reason: notInConversation('Other') })
  })
})
