/**
 * Your artefacts against the real test database (artefacts spec section 6, security rule 1): every artefact the person
 * may see across places, and nothing from a conversation they cannot read.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { getYourArtefacts } from '../yourArtefacts'

const as = (user: { id: string } | null) => ({ user }) as never
const html = Buffer.from('<h1>Plan</h1>')

async function shownIn(conversationId: string, person: string, id: string, over: Record<string, unknown> = {}) {
  return prisma.conversationArtefact.create({
    data: {
      id, conversationId, sourcePlaces: [`person:${person}`], title: id, kind: 'page', entry: 'index.html',
      madeInPlace: `person:${person}`, contentId: `${id}_00000001`, publishedAt: new Date(), firstShownAt: new Date(), shownAfterSeq: 0,
      files: [{ path: 'index.html', size: html.length, sha256: createHash('sha256').update(html).digest('hex') }], ...over,
    },
  })
}

describe('Your artefacts @SC-2246', () => {
  it("lists the person's own conversations' artefacts in their space, and none of anyone else's", async () => {
    const person = await createUserWithRole('MEMBER')
    const other = await createUserWithRole('MEMBER')
    const mine = await createConversation({ openedById: person.id })
    const theirs = await createConversation({ openedById: other.id })
    await shownIn(mine.id, person.id, '20261123T101500123Z-aaaaaaaa')
    await shownIn(mine.id, person.id, '20261123T101500124Z-bbbbbbbb', { deletedAt: new Date() })
    await shownIn(theirs.id, other.id, '20261123T101500125Z-cccccccc')
    const { artefacts } = await getYourArtefacts(undefined, as(person))
    expect(artefacts.map(a => a.id)).toEqual(['20261123T101500123Z-aaaaaaaa'])
    expect(artefacts[0]).toMatchObject({ conversationId: mine.id, place: { kind: 'space' } })
    expect((await getYourArtefacts(undefined, as(other))).artefacts.map(a => a.id)).toEqual(['20261123T101500125Z-cccccccc'])
  })

  it('needs someone signed in', async () => {
    await expect(getYourArtefacts(undefined, as(null))).rejects.toMatchObject({ statusCode: 401 })
  })
})
