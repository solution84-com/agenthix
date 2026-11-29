import { describe, expect, it } from 'vitest'
import type { InboxConversation } from '../../../shared/conversations/inbox'
import { homedIn, lastLineWords, whereLine, withLiveState, type ProjectConversationRow } from '../projectConversationRows'

const kernel = { id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }
const storefront = { id: 'p1', name: 'Storefront' }
function row(over: Partial<ProjectConversationRow> = {}): ProjectConversationRow {
  return {
    id: 'c1', title: 'Checkout redesign', place: { kind: 'project', id: 'p1', key: 'SF', name: 'Storefront' }, agent: kernel,
    lastMessageAt: '2026-11-27T10:00:00Z', lastSeq: 3, lastLine: { by: 'agent', text: 'Made next day the default' },
    needsYou: 0, unread: 0, working: false, openedByMe: true, ...over,
  }
}

describe("a project's conversation rows", () => {
  it('a conversation homed in the project says its home and agent', () => {
    expect(whereLine(row(), storefront)).toBe('Storefront · Kernel')
    expect(homedIn(row(), 'p1')).toBe(true)
  })

  it('one homed elsewhere that worked in the project says so', () => {
    expect(whereLine(row({ place: { kind: 'space' } }), storefront)).toBe('Your space · Kernel · worked in Storefront')
    expect(whereLine(row({ place: { kind: 'project', id: 'p2', key: 'PAY', name: 'Payments' } }), storefront)).toBe('Payments · Kernel · worked in Storefront')
  })

  it('the last line names who said it', () => {
    expect(lastLineWords(row())).toBe('Kernel: Made next day the default')
    expect(lastLineWords(row({ lastLine: { by: 'you', text: 'Thursday works' } }))).toBe('You: Thursday works')
    expect(lastLineWords(row({ lastLine: null }))).toBeNull()
  })

  it('names its members (never the viewer, hq leaves them out) and counts the rest, in place of its agent', () => {
    const p = (id: string, name: string) => ({ kind: 'person' as const, id, name, avatarUrl: null })
    const a = (id: string, name: string) => ({ kind: 'agent' as const, id, name, avatarUrl: null })
    expect(whereLine(row({ members: { others: [p('mia', 'Mia'), a('k', 'Kernel'), a('s', 'Scout')], more: 0 } }), storefront)).toBe('Storefront · Mia, Kernel and Scout')
    expect(whereLine(row({ members: { others: [p('mia', 'Mia'), a('k', 'Kernel'), a('s', 'Scout')], more: 2 } }), storefront)).toBe('Storefront · Mia, Kernel, Scout and 2 more')
    expect(whereLine(row({ place: { kind: 'space' }, members: { others: [p('leo', 'Leo')], more: 0 }, workedIn: ['p1'] }), storefront)).toBe('Your space · Leo · worked in Storefront')
  })

  it('names the last line’s author from hq’s `who`, the viewer as You', () => {
    expect(lastLineWords(row({ lastLine: { by: 'you', text: 'Thursday works for me', who: { kind: 'person', id: 'leo', name: 'Leo' } } }), 'sam')).toBe('Leo: Thursday works for me')
    expect(lastLineWords(row({ lastLine: { by: 'you', text: 'Thursday', who: { kind: 'person', id: 'sam', name: 'Sam' } } }), 'sam')).toBe('You: Thursday')
    expect(lastLineWords(row({ lastLine: { by: 'agent', text: 'Done', who: { kind: 'agent', id: 's', name: 'Scout' } } }), 'sam')).toBe('Scout: Done')
    expect(lastLineWords(row({ lastLine: { by: 'agent', text: 'Erased', who: { kind: 'person', id: 'x', name: 'Former member' } } }), 'sam')).toBe('Former member: Erased')
  })

  it("takes each row's state from the live list, keeps the project's rows only, newest first", () => {
    const live: InboxConversation[] = [
      { ...row({ id: 'c2' }), unread: 2, lastMessageAt: '2026-11-27T12:00:00Z' },
      { ...row({ id: 'other' }), title: 'Not in Storefront' },
    ]
    const out = withLiveState([row({ id: 'c1' }), row({ id: 'c2', openedByMe: false })], live)
    expect(out.map(r => r.id)).toEqual(['c2', 'c1'])
    expect(out[0]).toMatchObject({ unread: 2, openedByMe: false })
  })
})
