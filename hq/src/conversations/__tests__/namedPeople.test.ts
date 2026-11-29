/**
 * Everyone hq's own lines name by id is named as everywhere else (collaboration, someone else's run; members): the
 * people of the lines and the work this viewer is shown, an erased person as "Former member", and nobody named only in
 * a record hidden from them.
 */
import { describe, expect, it, vi } from 'vitest'

const { notices, work, users } = vi.hoisted(() => ({
  notices: [] as Array<{ body: string; sourcePlaces: string[]; channelId: string | null }>,
  work: [] as Array<{ authorisedById: string; sourcePlaces: string[]; channelId: string | null }>,
  users: [] as unknown[],
}))

vi.mock('wasp/server', () => ({
  prisma: {
    conversationMessage: { findMany: async () => notices },
    operation: { findMany: async () => work },
    user: { findMany: async () => users },
  },
}))
vi.mock('../sealing', () => ({ openJson: (s: string) => JSON.parse(s) }))

import { idsNamedBy, namedIn } from '../people'
import { filterFrom } from '../members/reading'

const row = (id: string, name: string, erased = false) => ({
  id, displayName: name, avatarUrl: null, coverUrl: null, deactivatedAt: null, erasedAt: erased ? new Date() : null, auth: null,
})

describe('the people hq’s lines name', () => {
  it('are read from each kind of line', () => {
    expect(idsNamedBy({ text: '', runAct: { act: 'stopped', byUserId: 'sam' } })).toEqual(['sam'])
    expect(idsNamedBy({ text: '', answeredPrivatelyFor: 'mia' })).toEqual(['mia'])
    expect(idsNamedBy({ text: '', wayIn: { askerId: 'leo' } })).toEqual(['leo'])
    expect(idsNamedBy({ text: '', membership: { change: 'home_passed', byUserId: null, toPersonId: 'mia' } })).toEqual(['mia'])
    expect(idsNamedBy({ text: '', membership: { change: 'added', byUserId: 'sam', personId: 'leo' } })).toEqual(['sam', 'leo'])
    expect(idsNamedBy({ text: 'Switched to a model' })).toEqual([])
  })

  it('are named for the viewer, an erased one as Former member, and never from a record hidden from them', async () => {
    notices.push(
      { body: JSON.stringify({ text: '', runAct: { act: 'approved', byUserId: 'gone' } }), sourcePlaces: [], channelId: null },
      { body: JSON.stringify({ text: '', membership: { change: 'added', byUserId: 'sam', personId: 'leo' } }), sourcePlaces: [], channelId: null },
      { body: JSON.stringify({ text: '', runAct: { act: 'stopped', byUserId: 'secret' } }), sourcePlaces: ['project:pay'], channelId: null },
    )
    work.push({ authorisedById: 'mia', sourcePlaces: [], channelId: null }, { authorisedById: 'hidden', sourcePlaces: [], channelId: 'payments' })
    users.push(row('gone', 'Gina', true), row('sam', 'Sam'), row('leo', 'Leo'), row('mia', 'Mia'), row('secret', 'Sid'), row('hidden', 'Hal'))
    const shown = filterFrom(new Set(['project:pay']), new Set(), new Map([['payments', 'project:pay']]))
    const named = await namedIn('c1', shown)
    expect(named.map(p => [p.id, p.name])).toEqual([['gone', 'Former member'], ['sam', 'Sam'], ['leo', 'Leo'], ['mia', 'Mia']])
  })
})
