// @vitest-environment jsdom
/** hq's membership lines and the newcomer's line (collaboration members spec), named on screen from ids. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { formatTime } from '@agenthix/ui/sessions'
import type { MembershipLine } from '@agenthix/core'
import type { ConversationMessageView } from '../../../../shared/conversations/protocol'

const h = vi.hoisted(() => ({ results: {} as Record<string, { data?: unknown; error?: unknown }> }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string, args: unknown) => (args === undefined ? { data: undefined } : h.results[q] ?? { data: undefined }),
  useAction: () => vi.fn(),
  getConversation: 'getConversation', getConversationMembers: 'getConversationMembers', getProjectMembers: 'getProjectMembers',
  getUserSettings: 'getUserSettings', getConversationPlaces: 'getConversationPlaces', getCopyPlaces: 'getCopyPlaces',
}))
vi.mock('../../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { MessageItem } from '../../MessageItem'
import { membershipOf, membershipWords } from '../membershipLineWords'
import { segmentsOf } from '../../parts/partSegments'

const at = '2026-11-27T10:52:00.000Z'
const t = formatTime(at)
function notice(body: Record<string, unknown>, channelId: string | null = null): ConversationMessageView {
  return {
    id: 'n1', seq: 3, clientMessageId: null, role: 'PLATFORM', authorId: null, agentId: null, kind: 'NOTICE', body, channelId,
    spoken: false, interrupted: false, operationId: null, turnId: null, queueState: null, createdAt: at,
  } as ConversationMessageView
}
const line = (over: Partial<MembershipLine>): MembershipLine => ({ change: 'added', byUserId: 'sam', personId: 'leo', at, ...over })
const work = { conversationId: 'c1', myId: 'sam', people: [] }
const names = new Map([['sam', 'Sam'], ['mia', 'Mia'], ['leo', 'Leo']])
const name = (me: string) => (id: string) => (id === me ? 'You' : names.get(id) ?? 'A teammate')

beforeEach(() => {
  h.results = {
    getConversation: { data: { id: 'c1', home: 'PERSON', taskId: null, projectId: null, named: [{ id: 'leo', name: 'Leo', avatarUrl: null }, { id: 'gone', name: 'Former member', avatarUrl: null }] } },
    getConversationMembers: { data: { members: [{ kind: 'person', whoId: 'mia', name: 'Mia' }] } },
  }
})
afterEach(cleanup)

describe('the words of a membership line @SC-2282', () => {
  it('reads a line only from a body that is one', () => {
    expect(membershipOf({ text: 'x' })).toBeNull()
    expect(membershipOf({ text: 'x', membership: { change: 'added', at } })).toBeNull()
    expect(membershipOf({ text: 'x', membership: { change: 'left', byUserId: null, personId: 'leo', at } })?.change).toBe('left')
  })

  it('names who did what, the viewer as you', () => {
    const agent = () => 'Kernel'
    expect(membershipWords(line({}), name('sam'), agent)?.main).toBe('You added Leo')
    expect(membershipWords(line({}), name('leo'), agent)?.main).toBe('Sam added you')
    expect(membershipWords(line({ personId: undefined, agentId: 'k' }), name('mia'), agent)?.main).toBe('Sam added Kernel')
    expect(membershipWords(line({ change: 'removed' }), name('mia'), agent)).toEqual({ main: 'Leo was removed by Sam', tail: 'Their work in this conversation stopped.' })
    expect(membershipWords(line({ change: 'left', byUserId: 'sam', personId: 'sam' }), name('mia'), agent)?.main).toBe('Sam left')
    expect(membershipWords(line({ change: 'left_organisation', byUserId: null }), name('mia'), agent)?.main).toBe('Leo left the organisation')
    expect(membershipWords(line({ change: 'made_admin', personId: 'mia' }), name('mia'), agent)?.main).toBe('Sam made you an admin')
    expect(membershipWords(line({ change: 'made_admin', byUserId: null, personId: 'mia' }), name('sam'), agent)?.main).toBe('Mia is now an admin')
    expect(membershipWords(line({ change: 'made_member', personId: 'mia' }), name('sam'), agent)?.main).toBe('You made Mia a member again')
    expect(membershipWords(line({ change: 'home_passed', byUserId: null, personId: 'sam', toPersonId: 'mia' }), name('mia'), agent)?.main).toBe('The home passed from Sam’s space to your own space')
  })

  it('leaves hq’s words for an agent it cannot name', () => {
    expect(membershipWords(line({ personId: undefined, agentId: 'k' }), name('sam'), () => null)).toBeNull()
  })
})

describe('a membership line in the thread', () => {
  it('names an erased person as the product does, from the view’s named people, with the time', () => {
    render(<MessageItem message={notice({ text: 'Someone left the conversation.', membership: line({ change: 'left', byUserId: 'gone', personId: 'gone' }) })} agent={null} work={work} />)
    expect(screen.getByTestId('membership-line').textContent).toBe(`Former member left · ${t}`)
  })

  it('says “You added Leo” to the one who added', () => {
    render(<MessageItem message={notice({ text: 'Someone was added to the conversation.', membership: line({}) })} agent={null} work={work} />)
    expect(screen.getByTestId('membership-line').textContent).toBe(`You added Leo · ${t}`)
  })

  it('says hq’s words while the names cannot be read', () => {
    h.results.getConversationMembers = { error: new Error('HQ did not answer') }
    render(<MessageItem message={notice({ text: 'Someone was added to the conversation.', membership: line({}) })} agent={null} work={work} />)
    expect(screen.getByTestId('membership-line').textContent).toBe(`Someone was added to the conversation · ${t}`)
  })
})

describe('the newcomer’s line', () => {
  const body = { text: 'Earlier messages from Storefront aren’t shown to you.', newcomer: { places: [{ projectId: 'p1', name: 'Storefront' }], others: false } }

  it('is hq’s sentence, where the earlier messages were', () => {
    render(<MessageItem message={notice(body, 'private-1')} agent={null} work={work} />)
    expect(screen.getByTestId('newcomer-line').textContent).toBe('Earlier messages from Storefront aren’t shown to you')
  })

  it('stands on its own in the timeline, not in an “Only you” block', () => {
    const m = notice(body, 'private-1')
    expect(segmentsOf([{ kind: 'message', message: m }]).map(s => s.kind)).toEqual(['item'])
  })
})
