/** The words the space pages say (spaces-screens.md N9, N10, N15, N16). */
import { describe, it, expect } from 'vitest'
import { checkedSpaceKey } from '../../spaceFields'
import { adminsLine, askAdmins, datesLine, lastAdminRefusal, namesOr, noProjectsWords, spaceKeyProblem, suggestSpaceKey } from '../spaceWords'

const sam = { name: 'Sam' }, priya = { name: 'Priya' }, lee = { name: 'Lee' }

describe('spaceWords', () => {
  it('names whom to ask; with nobody listed, an organisation admin, never that it has no admin (S8)', () => {
    expect(namesOr([sam, priya, lee])).toBe('Sam, Priya or Lee')
    expect(askAdmins([sam, priya])).toBe('Ask Sam or Priya.')
    expect(askAdmins([])).toBe('Ask an organisation admin.')
    expect(askAdmins([])).not.toMatch(/no admin/i)
  })

  it('writes N10’s people line, and no count unless one is given', () => {
    expect(adminsLine([sam, priya], 6)).toBe('Admins: Sam, Priya. 6 people')
    expect(adminsLine([sam])).toBe('Admin: Sam.')
    expect(adminsLine([], undefined, true)).toBe('No admin.')
    expect(adminsLine([], 3, true)).toBe('No admin. 3 people')
  })

  it('says nothing of its admins to anyone but an org admin when none is listed (S8)', () => {
    expect(adminsLine([])).toBe('')
    expect(adminsLine([], 3)).toBe('3 people')
    expect(adminsLine([sam], undefined, true)).toBe('Admin: Sam.')
  })

  it('says N15 and N16 as the spec writes them', () => {
    expect(noProjectsWords({ isAdmin: true, admins: [sam] })).toBe('No projects here yet.')
    expect(noProjectsWords({ isAdmin: false, admins: [sam, priya] })).toBe('Nothing here you can see yet. Ask Sam or Priya.')
    expect(noProjectsWords({ isAdmin: false, admins: [sam, priya], askedAbove: true })).toBe('Nothing here you can see yet.')
    expect(noProjectsWords({ isAdmin: false, admins: [], askedAbove: true })).toBe('Nothing here you can see yet.')
    expect(lastAdminRefusal('Finance')).toBe('Finance needs at least one admin. Make someone else an admin first. Nothing was changed.')
  })

  it('writes dates as days, Ongoing with none @SC-2308', () => {
    expect(datesLine(null, null)).toBe('Ongoing')
    expect(datesLine(new Date('2027-02-01'), new Date('2027-05-31'))).toBe('1 Feb 2027 – 31 May 2027')
    expect(datesLine(null, '2027-05-31T00:00:00.000Z')).toBe('Until 31 May 2027')
  })

  it('suggests a key hq takes, and refuses what hq refuses @SC-2303', () => {
    expect(suggestSpaceKey('Finance & Ops')).toBe('finance-ops')
    expect(suggestSpaceKey('2027 Café')).toBe('cafe')
    expect(suggestSpaceKey('!!')).toBe('')
    for (const ok of ['finance', 'shop-2', 'ab']) expect(spaceKeyProblem(ok)).toBeNull()
    for (const bad of ['a', '2x', 'x--y', 'x-', 'a'.repeat(33), 'ü-x']) expect(spaceKeyProblem(bad)).not.toBeNull()
    expect(spaceKeyProblem('general')).toMatch(/kept/)
    expect(spaceKeyProblem('person-abc')).toMatch(/kept/)
  })

  it('agrees with hq’s own key check on every case @SC-2303', () => {
    const takes = (k: string) => { try { checkedSpaceKey(k); return true } catch { return false } }
    for (const k of ['finance', 'shop-2', 'ab', 'a', '2x', 'x--y', 'x-', 'a'.repeat(32), 'a'.repeat(33), 'ü-x', 'general', 'person-abc', 'Finance']) {
      expect(spaceKeyProblem(k) === null, k).toBe(takes(k))
    }
  })
})
