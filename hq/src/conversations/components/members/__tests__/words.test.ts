import { describe, expect, it } from 'vitest'
import type { AddPersonFacts, ConversationHeaderMember, ConversationMemberView, ConversationMembersView } from '@agenthix/core'
import { homeWords, namesWords, pictureOf, whereAndWith } from '../headerWords'
import { addWords, addedByWords, leaveWords, nameOf, removeWords, roleWords, startedIt } from '../membersWords'

const other = (name: string, kind: 'person' | 'agent' = 'person'): ConversationHeaderMember => ({ kind, id: name.toLowerCase(), name, avatarUrl: null })
const member = (whoId: string, name: string, over: Partial<ConversationMemberView> = {}): ConversationMemberView => ({
  id: `m-${whoId}`, kind: 'person', whoId, name, avatarUrl: null, role: 'MEMBER', joinedAt: '2026-11-27T10:00:00.000Z', addedById: 'sam', ...over,
})
const sam = member('sam', 'Sam Achebe', { role: 'ADMIN', addedById: 'sam' })
const mia = member('mia', 'Mia Kovac')
const scout = member('scout', 'Scout', { kind: 'agent', addedById: 'mia' })
const view = (over: Partial<ConversationMembersView> = {}): ConversationMembersView => ({
  members: [sam, mia, scout], role: 'ADMIN', leavingDeletes: false, leavingMakesAdmin: null, leavingPassesHomeTo: null, ...over,
})
const facts = (over: Partial<AddPersonFacts> = {}): AddPersonFacts => ({
  alreadyIn: false, leftOrganisation: false, wontSee: [], onlyYouRead: false, answersUsedYourMemory: false, homeIsAPersonsSpace: false, ...over,
})

describe('the header’s second line and picture @SC-shared-header', () => {
  it('names the home: a project, your space, or someone’s space', () => {
    expect(homeWords({ kind: 'project', projectId: 'p', name: 'Storefront' })).toBe('Storefront')
    expect(homeWords({ kind: 'space', personId: 'sam', name: 'Sam', yours: true })).toBe('Your space')
    expect(homeWords({ kind: 'space', personId: 'sam', name: 'Sam', yours: false })).toBe("Sam's space")
  })

  it('names the first three others, then a count', () => {
    expect(namesWords(['Kernel'])).toBe('Kernel')
    expect(namesWords(['Mia', 'Kernel'])).toBe('Mia and Kernel')
    expect(namesWords(['Mia', 'Kernel', 'Scout'])).toBe('Mia, Kernel and Scout')
    expect(namesWords(['Mia', 'Kernel', 'Scout', 'Leo', 'Ledger'])).toBe('Mia, Kernel, Scout and 2 more')
  })

  it('says where, then with whom; the home alone when nobody else is in it', () => {
    const home = { kind: 'project' as const, projectId: 'p', name: 'Storefront' }
    expect(whereAndWith({ home, others: [other('Mia'), other('Kernel', 'agent'), other('Scout', 'agent')] })).toBe('Storefront · Mia, Kernel and Scout')
    expect(whereAndWith({ home: { kind: 'space', personId: 'me', name: 'Sam', yours: true }, others: [other('Leo')] })).toBe('Your space · Leo')
    expect(whereAndWith({ home, others: [] })).toBe('Storefront')
  })

  it('is the other member in a direct chat, the first two by join order in a group', () => {
    expect(pictureOf([other('Kernel', 'agent')]).map(o => o.name)).toEqual(['Kernel'])
    expect(pictureOf([other('Mia'), other('Kernel', 'agent'), other('Scout', 'agent')]).map(o => o.name)).toEqual(['Mia', 'Kernel'])
  })
})

describe('Members’ words @SC-shared-members', () => {
  it('names a person from their id: you, a member, or a former member', () => {
    expect(nameOf(view().members, 'sam', 'mia')).toBe('Sam Achebe')
    expect(nameOf(view().members, 'mia', 'mia')).toBe('you')
    expect(nameOf(view().members, 'gone', 'mia')).toBe('a former member')
    expect(nameOf(view().members, null, 'mia')).toBe('a former member')
  })

  it('marks who started it and who added an agent', () => {
    expect(startedIt(sam)).toBe(true)
    expect(startedIt(mia)).toBe(false)
    expect(addedByWords(view().members, scout, 'sam')).toBe('Added by Mia Kovac')
    expect(addedByWords(view().members, scout, 'mia')).toBe('Added by you')
  })

  it('tells an admin what admins do, and a member who the admin is', () => {
    expect(roleWords(view(), 'sam')).toBe('Admins remove people, rename, change settings, archive and delete. Any member can add people and agents.')
    expect(roleWords(view({ role: 'MEMBER' }), 'mia')).toBe('You can read, write, add people and agents, and leave. Sam Achebe is the admin.')
  })

  it('tells the last admin leaving who becomes admin, and whose space the home becomes', () => {
    const w = leaveWords(view({ leavingMakesAdmin: 'mia', leavingPassesHomeTo: 'mia' }), 'Pricing ideas')
    expect(w.title).toBe('Leave “Pricing ideas”?')
    expect(w.body).toContain('You are its last admin: Mia Kovac becomes admin.')
    expect(w.body.join(' ')).toContain("it becomes Mia Kovac's space")
    expect(w.deletes).toBe(false)
  })

  it('tells the last person that leaving deletes it', () => {
    const w = leaveWords(view({ leavingDeletes: true }), 'Pricing ideas')
    expect(w).toMatchObject({ title: 'Leave and delete “Pricing ideas”?', confirm: 'Leave and delete', deletes: true })
  })

  it('says removing stops their work, and keeps their words', () => {
    expect(removeWords(mia).body).toBe('Mia Kovac stops seeing it, and work they started in it stops. What they wrote stays.')
  })
})

describe('what the adder is told first @SC-shared-joining', () => {
  it('names each place they cannot access, with its earlier messages', () => {
    const w = addWords(facts({ wontSee: [{ place: 'project:p', kind: 'project', name: 'Storefront', earlierMessages: 3 }] }), 'Leo', 'Kernel')
    expect(w.warnings).toEqual(["Leo can't access Storefront. Leo won't see 3 earlier messages from Storefront, and new work there will be shown only to people who can access it."])
    expect(w.counted).toBe('Only places you can access are counted.')
    expect(w.refused).toBeNull()
  })

  it('names a home they cannot access before any work there, with nothing counted (design review 1, finding 7)', () => {
    const w = addWords(facts({ wontSee: [{ place: 'project:p', kind: 'project', name: 'Storefront', earlierMessages: 0 }] }), 'Leo', 'Kernel')
    expect(w.warnings).toEqual(["Leo can't access Storefront. New work there will be shown only to people who can access it."])
    expect(w.counted).toBeNull()
  })

  it('warns that answers used your memory, in a conversation only you read', () => {
    const w = addWords(facts({ onlyYouRead: true, answersUsedYourMemory: true, homeIsAPersonsSpace: true, offerHomeChange: true }), 'Mia', 'Kernel')
    expect(w.warnings).toEqual(['Mia will see the earlier messages, including answers that used what Kernel remembers about you.'])
    expect(w.offerHomeChange).toBe('Work here stays private to whoever asks. Move this conversation to a project to share the work?')
  })

  it('offers nothing to someone who left the organisation, or is in it already', () => {
    expect(addWords(facts({ leftOrganisation: true }), 'Leo', null).refused).toBe("Leo is no longer in the organisation, so they can't be added.")
    expect(addWords(facts({ alreadyIn: true }), 'Leo', null).refused).toBe('Leo is already in this conversation.')
  })

  it('says nothing more when there is nothing they will not see', () => {
    expect(addWords(facts(), 'Leo', 'Kernel')).toEqual({ refused: null, warnings: [], counted: null, offerHomeChange: null })
  })
})
