/**
 * The places the lead is told of every turn, read from the real test database (agent knowledge spec, part 4, P6):
 * for the one person who reads the turn's part, where work runs by default and the places the conversation already
 * used that they can open now, so a place the person lost is no longer named.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { placesForLead, placesTurnBlock } from '../placesBlock'

let person: { id: string }
let agent: { id: string }
let shop: { id: string }


beforeEach(async () => {
  person = await createUserWithRole('MEMBER')
  agent = await createAgent({ name: 'Kernel' })
  shop = await createProject({ name: 'Shop', slug: 'shop' })
  await joinProjectAs(shop.id, person.id, 'MEMBER')
})

/** A place the person added with *Add place…* before places were asked for: read as a place already used. */
const addedBefore = (conversationId: string, projectId: string) =>
  prisma.conversationPlace.create({ data: { conversationId, placeKind: 'PROJECT', projectId, addedById: person.id } })

describe('the places the lead is told of (P6) @SC-1438', () => {
  it("a project's conversation: the project by its name, where work runs when the person names no place", async () => {
    const conversation = await createConversation({ openedById: person.id, agentId: agent.id, home: 'PROJECT', projectId: shop.id })
    expect(await placesForLead(conversation.id, person.id)).toEqual({
      own: { kind: 'project', projectId: shop.id, name: 'Shop', level: 'shop' },
      added: [],
      asked: true,
    })
  })

  it("the person's own conversation: Your space, then a place already used that they can open", async () => {
    const conversation = await createConversation({ openedById: person.id, agentId: agent.id })
    await addedBefore(conversation.id, shop.id)
    const places = await placesForLead(conversation.id, person.id)
    expect(places).toEqual({
      own: { kind: 'user', name: 'Your space', level: 'personal' },
      added: [{ kind: 'project', projectId: shop.id, name: 'Shop', level: 'shop' }],
      asked: true,
    })
    expect(placesTurnBlock(places!)).toContain('- Shop (its pages are named shop:): worked in earlier in this conversation')
  })

  it('a place the person lost is no longer named @SC-1437', async () => {
    const conversation = await createConversation({ openedById: person.id, agentId: agent.id })
    await addedBefore(conversation.id, shop.id)
    await prisma.projectMember.deleteMany({ where: { projectId: shop.id, userId: person.id } })
    const places = await placesForLead(conversation.id, person.id)
    expect(places?.added).toEqual([])
    expect(placesTurnBlock(places!)).not.toContain('Shop')
  })

  it('names nothing for a turn with no one person to name them for', async () => {
    const conversation = await createConversation({ openedById: person.id, agentId: agent.id })
    expect(await placesForLead(conversation.id)).toBeNull()
  })
})
