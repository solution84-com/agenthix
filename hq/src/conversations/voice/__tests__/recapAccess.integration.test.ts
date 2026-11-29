/**
 * A sole reader who loses a place (collaboration safeguards, section 8; security rules 13 and 24), against the real
 * test database: the voice recap, one unlabelled text that may summarise that place's result, is cleared in every
 * conversation the person is in, so the light model never reads it to them again. Other conversations keep theirs.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createUser } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<any>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})

import { forgetVoiceRecapsOf } from '../recapAccess'
import { listeningContext } from '../listening/reads'

const RECAP = 'Leo asked about the Payments refunds; three were over the limit.'

describe('the voice recap when access is lost', () => {
  it('is cleared in the conversations of the person named, and no longer read to them', async () => {
    const leos = await createConversation()
    const others = await createConversation()
    await prisma.conversation.updateMany({ where: { id: { in: [leos.id, others.id] } }, data: { voiceRecap: RECAP } })
    const leo = leos.openedById
    expect((await listeningContext({ conversationId: leos.id, holderId: leo }, 0)).recap).toBe(RECAP)

    expect(await forgetVoiceRecapsOf([leo])).toBe(1)

    expect((await listeningContext({ conversationId: leos.id, holderId: leo }, 0)).recap).toBeNull()
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: others.id } })).voiceRecap).toBe(RECAP)
  })

  it('names nobody: clears nothing', async () => {
    await createUser()
    expect(await forgetVoiceRecapsOf([])).toBe(0)
  })
})
