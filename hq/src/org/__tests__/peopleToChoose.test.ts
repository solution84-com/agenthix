/**
 * The organisation's people to choose from (collaboration members: anyone in the organisation can be added): any
 * member of the organisation reads it, someone outside it is refused before any person is read, and each person comes
 * with their id, name and picture only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { me, everyone, reads } = vi.hoisted(() => ({
  me: { value: null as unknown },
  everyone: { value: [] as unknown[] },
  reads: [] as string[],
}))

vi.mock('wasp/server', () => ({
  prisma: {
    user: {
      findUnique: async () => { reads.push('me'); return me.value },
      findMany: async () => { reads.push('people'); return everyone.value },
    },
  },
  HttpError: class extends Error { constructor(readonly statusCode: number, message?: string) { super(message) } },
}))
vi.mock('../../demo/visitors', () => ({ hideOtherVisitors: () => ({}) }))

import { choosable, getOrgPeopleToChoose } from '../peopleToChoose'

const person = (id: string, displayName: string | null, handle: string) => ({
  id, displayName, avatarUrl: `/p/${id}.png`, coverUrl: null, deactivatedAt: null, erasedAt: null,
  auth: { identities: [{ providerUserId: handle }] },
})
const member = { deactivatedAt: null, erasedAt: null, settings: { role: 'MEMBER' } }

beforeEach(() => {
  reads.length = 0
  me.value = member
  everyone.value = [person('u2', 'Mia', 'mia.k'), person('u1', null, 'leo')]
})

describe("the organisation's people to choose from", () => {
  it('gives any member each person’s id, name and picture, by name, and nothing else', async () => {
    const found = await getOrgPeopleToChoose({}, { user: { id: 'u9' } })
    expect(found).toEqual({ people: [{ id: 'u1', name: 'leo', avatarUrl: '/p/u1.png' }, { id: 'u2', name: 'Mia', avatarUrl: '/p/u2.png' }], more: false })
    expect(JSON.stringify(found)).not.toContain('mia.k')
  })

  it('refuses someone signed out, and reads nothing', async () => {
    await expect(getOrgPeopleToChoose({}, {})).rejects.toMatchObject({ statusCode: 401 })
    expect(reads).toEqual([])
  })

  it.each([
    ['with no account', null],
    ['who left the organisation', { ...member, deactivatedAt: new Date() }],
    ['who was erased', { ...member, erasedAt: new Date() }],
    ['with no role in it', { ...member, settings: null }],
  ])('refuses someone %s, before any person is read', async (_what, row) => {
    me.value = row
    await expect(getOrgPeopleToChoose({}, { user: { id: 'u9' } })).rejects.toMatchObject({ statusCode: 403 })
    expect(reads).toEqual(['me'])
  })

  it('searches by name only, and says when it left some out', () => {
    const people = [{ id: 'a', name: 'Sam', avatarUrl: null }, { id: 'b', name: 'Samira', avatarUrl: null }, { id: 'c', name: 'Leo', avatarUrl: null }]
    expect(choosable(people, 'sam').people.map(p => p.id)).toEqual(['a', 'b'])
    expect(choosable(people, undefined, 2)).toEqual({ people: [people[2], people[0]], more: true })
  })

  it('refuses a search that is not short text', async () => {
    await expect(getOrgPeopleToChoose({ search: 'x'.repeat(81) }, { user: { id: 'u9' } })).rejects.toMatchObject({ statusCode: 400 })
  })
})
