/** Membership holds (collaboration security rule 12) and a space home never stays with a non-member (rule 22). */
import { describe, expect, it } from 'vitest'
import { MEMBER_REFUSALS, departureOf, missingAdmin, removalRefusal, roleChangeRefusal, type MemberFact } from '../roles'

let n = 0
const at = (minute: number) => new Date(Date.UTC(2026, 10, 26, 9, minute))
const person = (personId: string, role: 'ADMIN' | 'MEMBER', minute: number): MemberFact => ({ id: `m${++n}`, personId, agentId: null, role, joinedAt: at(minute) })
const agent = (agentId: string, minute: number): MemberFact => ({ id: `m${++n}`, personId: null, agentId, role: 'MEMBER', joinedAt: at(minute) })

const PROJECT_HOME = { spaceOf: null }

describe('leaving, or being removed @SC-2275', () => {
  it('changes nothing else while an admin remains', () => {
    const members = [person('sam', 'ADMIN', 0), person('mia', 'MEMBER', 1)]
    expect(departureOf(members, 'mia', PROJECT_HOME)).toMatchObject({ promote: null, homePassesTo: null, lastPerson: false })
  })

  it('makes the longest-standing person admin when the last admin goes, never an agent', () => {
    const kernel = agent('kernel', 1)
    const mia = person('mia', 'MEMBER', 2)
    const members = [person('sam', 'ADMIN', 0), kernel, mia, person('leo', 'MEMBER', 3)]
    expect(departureOf(members, 'sam', PROJECT_HOME)!.promote).toBe(mia)
  })

  it('promotes nobody when another admin stays', () => {
    const members = [person('sam', 'ADMIN', 0), person('mia', 'ADMIN', 1), person('leo', 'MEMBER', 2)]
    expect(departureOf(members, 'sam', PROJECT_HOME)!.promote).toBeNull()
  })

  it("passes a home that is the leaver's own space to the longest-standing admin's space, in the same step", () => {
    const members = [person('sam', 'ADMIN', 0), person('mia', 'MEMBER', 1), person('leo', 'ADMIN', 2)]
    expect(departureOf(members, 'sam', { spaceOf: 'sam' })!.homePassesTo).toBe('leo')
  })

  it('passes it to the person just made admin when no admin was left', () => {
    const members = [person('sam', 'ADMIN', 0), person('mia', 'MEMBER', 1)]
    expect(departureOf(members, 'sam', { spaceOf: 'sam' })).toMatchObject({ promote: { personId: 'mia' }, homePassesTo: 'mia' })
  })

  it("leaves a space home alone when someone other than its owner goes, and a project's always", () => {
    const members = [person('sam', 'ADMIN', 0), person('mia', 'MEMBER', 1)]
    expect(departureOf(members, 'mia', { spaceOf: 'sam' })!.homePassesTo).toBeNull()
    expect(departureOf(members, 'sam', PROJECT_HOME)!.homePassesTo).toBeNull()
  })

  it('says when the last person is going, so the conversation is deleted rather than left with nobody', () => {
    expect(departureOf([person('sam', 'ADMIN', 0), agent('kernel', 1)], 'sam', { spaceOf: 'sam' })).toMatchObject({ lastPerson: true, promote: null })
  })

  it('is nothing for someone who is not in it', () => {
    expect(departureOf([person('sam', 'ADMIN', 0)], 'mia', PROJECT_HOME)).toBeNull()
  })
})

describe('roles', () => {
  const sam = person('sam', 'ADMIN', 0)
  const mia = person('mia', 'MEMBER', 1)
  const kernel = agent('kernel', 2)
  const members = [sam, mia, kernel]

  it('lets only an admin promote, demote or remove', () => {
    expect(roleChangeRefusal(members, 'mia', sam, 'MEMBER')).toBe(MEMBER_REFUSALS.adminOnly)
    expect(removalRefusal(members, 'mia', sam)).toBe(MEMBER_REFUSALS.adminOnly)
    expect(roleChangeRefusal(members, 'sam', mia, 'ADMIN')).toBeNull()
    expect(removalRefusal(members, 'sam', mia)).toBeNull()
  })

  it('gives no say to someone who is not in the conversation, whatever they are elsewhere', () => {
    expect(roleChangeRefusal(members, 'a-project-admin', mia, 'ADMIN')).toBe(MEMBER_REFUSALS.adminOnly)
    expect(removalRefusal(members, 'a-project-admin', mia)).toBe(MEMBER_REFUSALS.adminOnly)
  })

  it('never makes an agent an admin', () => {
    expect(roleChangeRefusal(members, 'sam', kernel, 'ADMIN')).toBe(MEMBER_REFUSALS.agentNeverAdmin)
  })

  it('never demotes the last admin', () => {
    expect(roleChangeRefusal(members, 'sam', sam, 'MEMBER')).toBe(MEMBER_REFUSALS.lastAdmin)
    const two = [sam, { ...mia, role: 'ADMIN' as const }]
    expect(roleChangeRefusal(two, 'sam', sam, 'MEMBER')).toBeNull()
  })

  it('has a person take themselves out by leaving, not by removing', () => {
    expect(removalRefusal(members, 'sam', sam)).toBe(MEMBER_REFUSALS.removeYourself)
  })

  it('finds the person to make admin in a conversation found without one', () => {
    expect(missingAdmin([{ ...sam, role: 'MEMBER' }, mia, kernel])).toMatchObject({ personId: 'sam' })
    expect(missingAdmin(members)).toBeNull()
    expect(missingAdmin([kernel])).toBeNull()
  })
})

describe('succession chooses only among people still in the organisation', () => {
  const left = (fact: MemberFact): MemberFact => ({ ...fact, active: false })

  it('never makes a person who has left the organisation admin', () => {
    const gone = left(person('dana', 'MEMBER', 1))
    const mia = person('mia', 'MEMBER', 2)
    expect(departureOf([person('sam', 'ADMIN', 0), gone, mia], 'sam', PROJECT_HOME)!.promote).toBe(mia)
  })

  it("never passes a space home to someone who has left, even a longer-standing admin", () => {
    const gone = left(person('dana', 'ADMIN', 1))
    const mia = person('mia', 'ADMIN', 2)
    expect(departureOf([person('sam', 'ADMIN', 0), gone, mia], 'sam', { spaceOf: 'sam' })).toMatchObject({ promote: null, homePassesTo: 'mia' })
  })

  it('treats a conversation where only people who have left would stay as the last person going: nobody is chosen', () => {
    const departure = departureOf([person('sam', 'ADMIN', 0), left(person('dana', 'MEMBER', 1))], 'sam', { spaceOf: 'sam' })
    expect(departure).toMatchObject({ promote: null, homePassesTo: null, lastPerson: true })
  })

  it('finds an heir only among people still in the organisation', () => {
    expect(missingAdmin([left(person('dana', 'MEMBER', 0)), person('mia', 'MEMBER', 1)])).toMatchObject({ personId: 'mia' })
    expect(missingAdmin([left(person('dana', 'MEMBER', 0))])).toBeNull()
  })
})
