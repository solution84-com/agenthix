/**
 * Which model answers in a shared conversation, against the real test database (the unit's collaboration spec, *Which
 * model answers*; adr-0218): a person's own plan serves their work only while they alone are in the conversation, the
 * line saying so is written once, each person's pick is their own, and talk is billed to the home, attributed to its
 * asker. No provider is called.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createUserWithRole } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

import { appendMessage } from '../../store/messages'
import { addPerson } from '../../members/membership'
import { readSnapshot } from '../../../routing/snapshot'
import { talkingRequest } from '../../access/talkingModel'
import { noteOrganisationModels } from '../organisationModels'
import { personPickValue, setPersonPick } from '../personPick'
import { openJson } from '../../sealing'
import { AUTOMATIC_MODEL } from '@agenthix/core'

async function world() {
  const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const kernel = await createAgent({ name: 'Kernel' })
  const conversation = await createConversation({ openedById: sam.id, agentId: kernel.id, home: 'PERSON' })
  const plan = await prisma.aiProvider.create({
    data: { name: 'Sam’s Claude subscription', vendor: 'anthropic', credentialKind: 'subscription', ownerUserId: sam.id, termsAcceptedAt: new Date() },
  })
  const org = await prisma.aiProvider.create({ data: { name: 'Anthropic', vendor: 'anthropic', credentialKind: 'api_key' } })
  return { sam, mia, kernel, conversation, plan, org }
}

const ref = (c: { id: string; openedById: string; agentId: string | null }) =>
  ({ id: c.id, home: 'PERSON' as const, projectId: null, taskId: null, openedById: c.openedById, agentId: c.agentId })

describe('which model answers @SC-2291', () => {
  describe("a person's own plan @SC-shared-models", () => {
    it('serves only while its owner alone is in the conversation; then the line is written once, naming who can read @SC-2292', async () => {
      const { sam, mia, conversation } = await world()
      const req = { purpose: 'worker' as const, place: { kind: 'own' as const, userId: sam.id }, userId: sam.id, conversationId: conversation.id }
      expect((await readSnapshot(req)).othersIn).toBeUndefined()
      expect(await noteOrganisationModels(ref(conversation), appendMessage)).toBeNull()

      await addPerson(conversation.id, sam.id, mia.id)
      expect((await readSnapshot(req)).othersIn).toBe(true)
      const line = await noteOrganisationModels(ref(conversation), appendMessage)
      expect(line?.kind).toBe('NOTICE')
      expect(JSON.stringify(line?.body)).toContain("Kernel now answers on the organisation's models, since")
      expect(await noteOrganisationModels(ref(conversation), appendMessage)).toBeNull()
      // Beside it, hq's line that Sam added Mia (members/lines.ts), which is not this line.
      const notices = (await prisma.conversationMessage.findMany({ where: { conversationId: conversation.id, kind: 'NOTICE' } }))
        .filter(n => !('membership' in (openJson(n.body) as object)))
      expect(notices).toHaveLength(1)
      expect(notices[0]!.sourcePlaces).toEqual([])
    })
  })

  describe("each person's own pick @SC-shared-models", () => {
    it("is kept on their member row, read back only for them, and Automatic leaves every agent on its own", async () => {
      const { sam, mia, conversation, org } = await world()
      await addPerson(conversation.id, sam.id, mia.id)
      const pick = { providerId: org.id, model: 'claude-opus-4-5' }
      await setPersonPick(ref(conversation), mia.id, pick)
      expect(await personPickValue(conversation.id, mia.id)).toBe(`${org.id}/claude-opus-4-5`)
      expect(await personPickValue(conversation.id, sam.id)).toBe(AUTOMATIC_MODEL)
      const forMia = await readSnapshot(await talkingRequest(ref(conversation), mia.id))
      const forSam = await readSnapshot(await talkingRequest(ref(conversation), sam.id))
      expect(forMia.personPick).toEqual(pick)
      expect(forSam.personPick).toBeUndefined()
      expect(forMia.conversationModel).toBeNull()
      // Her switch's line is in her own Private channel, which only she reads.
      const line = await prisma.conversationMessage.findFirstOrThrow({ where: { conversationId: conversation.id, kind: 'NOTICE' } })
      expect(line.channelId).not.toBeNull()
      expect(line.sourcePlaces).toEqual([`person:${mia.id}`])
      await setPersonPick(ref(conversation), mia.id, null)
      expect(await personPickValue(conversation.id, mia.id)).toBe(AUTOMATIC_MODEL)
    })

    it("a conversation's fixed model is not read: each person's pick is", async () => {
      const { sam, conversation, org } = await world()
      await prisma.conversation.update({ where: { id: conversation.id }, data: { talkingModel: 'claude-opus-4-5', talkingProviderId: org.id } })
      expect((await readSnapshot(await talkingRequest(ref(conversation), sam.id))).conversationModel).toBeNull()
    })
  })

  describe('talk billed to the home, attributed to its asker @SC-shared-models', () => {
    it("Mia's message in a conversation homed in Sam's space: Sam's space pays, Mia is named", async () => {
      const { sam, mia, conversation } = await world()
      await addPerson(conversation.id, sam.id, mia.id)
      const req = await talkingRequest(ref(conversation), mia.id)
      expect(req.place).toEqual({ kind: 'own', userId: sam.id })
      expect(req.userId).toBe(mia.id)
    })
  })
})
