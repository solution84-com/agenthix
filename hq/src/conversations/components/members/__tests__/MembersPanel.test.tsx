// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ConversationHeaderView, ConversationMembersView } from '@agenthix/core'

type Read = { data: unknown; error: unknown; isLoading?: boolean; refetch?: () => void }
const h = vi.hoisted(() => ({
  reads: {} as Record<string, Read>,
  setRole: vi.fn(), remove: vi.fn(), leave: vi.fn(), add: vi.fn(), mention: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getConversationMembers: 'getConversationMembers', getAddPersonFacts: 'getAddPersonFacts', getOrgPeopleToChoose: 'getOrgPeopleToChoose',
  getConversationAgentChoices: 'getConversationAgentChoices',
  setConversationMemberRole: (a: unknown) => h.setRole(a),
  removeConversationMember: (a: unknown) => h.remove(a),
  leaveConversation: (a: unknown) => h.leave(a),
  addConversationMember: (a: unknown) => h.add(a),
  setAgentsAnswerOnlyWhenMentioned: (a: unknown) => h.mention(a),
  useQuery: (q: string, _args: unknown, opts?: { enabled?: boolean }) =>
    opts?.enabled === false ? { data: undefined, error: null, isLoading: false } : (h.reads[q] ?? { data: undefined, error: null, isLoading: true }),
}))
vi.mock('../../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => <i /> }))
vi.mock('../../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => <i /> }))
// The ui package's search field draws ui's own copy of its icons, which a test of hq cannot render.
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()),
  SearchField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))

import { MembersPanel } from '../MembersPanel'

const header: ConversationHeaderView = {
  title: 'Checkout redesign', home: { kind: 'project', projectId: 'p1', name: 'Storefront' },
  others: [{ kind: 'person', id: 'mia', name: 'Mia Kovac', avatarUrl: null }, { kind: 'agent', id: 'kernel', name: 'Kernel', avatarUrl: null }, { kind: 'agent', id: 'scout', name: 'Scout', avatarUrl: null }],
  peopleOnly: false, role: 'ADMIN', mayChangeHome: true, counts: { artefacts: 0, photosAndFiles: 0 },
}
const members = (over: Partial<ConversationMembersView> = {}): ConversationMembersView => ({
  members: [
    { id: 'm1', kind: 'person', whoId: 'sam', name: 'Sam Achebe', avatarUrl: null, role: 'ADMIN', joinedAt: '2026-11-27T09:00:00.000Z', addedById: 'sam' },
    { id: 'm2', kind: 'person', whoId: 'mia', name: 'Mia Kovac', avatarUrl: null, role: 'MEMBER', joinedAt: '2026-11-27T09:01:00.000Z', addedById: 'sam' },
    { id: 'm3', kind: 'agent', whoId: 'scout', name: 'Scout', avatarUrl: null, role: 'MEMBER', joinedAt: '2026-11-27T09:02:00.000Z', addedById: 'mia' },
  ],
  role: 'ADMIN', leavingDeletes: false, leavingMakesAdmin: null, leavingPassesHomeTo: null, ...over,
})
const onLeft = vi.fn()
const onClose = vi.fn()
const panel = (me = 'sam') => render(
  <MembersPanel conversationId="c1" title="Checkout redesign" header={header} leadId="kernel" me={me} onClose={onClose} onLeft={onLeft} onChangeHome={() => {}} />,
)

beforeEach(() => {
  h.reads = { getConversationMembers: { data: members(), error: null } }
  for (const f of [h.setRole, h.remove, h.leave, h.add, h.mention]) f.mockReset().mockResolvedValue({ conversationId: 'c1', affected: [], promotedPersonId: null, homePassedTo: null })
  onLeft.mockReset()
  onClose.mockReset()
})
afterEach(cleanup)

describe('Members @SC-shared-members @SC-2275 @SC-2282', () => {
  it('lists people with their roles, and agents with the lead and who added each', () => {
    panel()
    const people = screen.getByRole('list', { name: 'People' })
    expect(within(people).getAllByTestId('member-row').map(r => r.textContent)).toEqual(['Sam AchebeyouStarted itAdmin', 'Mia KovacMember'])
    const agents = screen.getByRole('list', { name: 'Agents' })
    expect(within(agents).getAllByTestId('member-row').map(r => r.textContent)).toEqual(['KernelLead · decides who answers', 'ScoutAdded by Mia Kovac'])
    expect(screen.getByText('Agents · 2')).toBeTruthy()
    expect(screen.getByTestId('members-role-words').textContent).toContain('Admins remove people')
  })

  it('gives an admin Make admin and Remove on someone else, none on themselves', async () => {
    panel()
    expect(screen.queryByRole('button', { name: 'Sam Achebe: actions' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make admin' }))
    await waitFor(() => expect(h.setRole).toHaveBeenCalledWith({ conversationId: 'c1', memberId: 'm2', role: 'ADMIN' }))
  })

  it('asks before removing, then removes', async () => {
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from the conversation' }))
    expect(screen.getByText('Mia Kovac stops seeing it, and work they started in it stops. What they wrote stays.')).toBeTruthy()
    expect(h.remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(h.remove).toHaveBeenCalledWith({ conversationId: 'c1', memberId: 'm2' }))
  })

  it('gives a member no actions on anyone, and names the admin', () => {
    h.reads.getConversationMembers = { data: members({ role: 'MEMBER' }), error: null }
    panel('mia')
    expect(screen.queryByRole('button', { name: /: actions$/ })).toBeNull()
    expect(screen.getByTestId('members-role-words').textContent).toBe('You can read, write, add people and agents, and leave. Sam Achebe is the admin.')
  })

  it('tells the last admin leaving who becomes admin, then leaves', async () => {
    h.reads.getConversationMembers = { data: members({ leavingMakesAdmin: 'mia' }), error: null }
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Leave the conversation' }))
    expect(screen.getByText('You are its last admin: Mia Kovac becomes admin.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    await waitFor(() => expect(onLeft).toHaveBeenCalled())
    expect(h.leave).toHaveBeenCalledWith({ conversationId: 'c1' })
  })

  it('confirms the last person’s leave deletes it, and sends that confirmation', async () => {
    h.reads.getConversationMembers = { data: members({ leavingDeletes: true }), error: null }
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Leave the conversation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave and delete' }))
    await waitFor(() => expect(h.leave).toHaveBeenCalledWith({ conversationId: 'c1', deleteIfLast: true }))
    expect(onLeft).toHaveBeenCalled()
  })

  it('says why a press failed, in the dialog, and changes nothing on screen', async () => {
    h.setRole.mockRejectedValue(Object.assign(new Error('A conversation always has an admin. Make someone else an admin first. Nothing was changed.'), { statusCode: 409 }))
    h.reads.getConversationMembers = { data: members({ members: members().members.map(m => (m.whoId === 'mia' ? { ...m, role: 'ADMIN' as const } : m)) }), error: null }
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make member' }))
    expect(await screen.findByText('Mia Kovac is still an admin')).toBeTruthy()
    expect(screen.getByText(/Make someone else an admin first/)).toBeTruthy()
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('keeps Remove\'s dialog open under a failure that asking again may change, with Try again that removes', async () => {
    h.remove.mockRejectedValueOnce(new Error('HQ did not answer.'))
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from the conversation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Mia Kovac was not removed')).toBeTruthy()
    expect(screen.getByText('Mia Kovac stops seeing it, and work they started in it stops. What they wrote stays.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(h.remove).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('Mia Kovac stops seeing it, and work they started in it stops. What they wrote stays.')).toBeNull())
  })

  it('offers Try again on a failed Make admin, and none on a final refusal', async () => {
    h.setRole.mockRejectedValueOnce(new Error('HQ did not answer.'))
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make admin' }))
    expect(await screen.findByText('Mia Kovac was not made admin')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(h.setRole).toHaveBeenCalledTimes(2))
    cleanup()
    h.setRole.mockRejectedValueOnce(Object.assign(new Error('Only admins can change this.'), { statusCode: 403 }))
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make admin' }))
    expect(await screen.findByText('Mia Kovac was not made admin')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('offers no Add in an agent conversation: nobody joins one, it is its person’s alone', () => {
    render(<MembersPanel conversationId="c1" title="t" header={header} leadId="kernel" me="sam" agentConversation onClose={onClose} onLeft={onLeft} />)
    expect(screen.queryByRole('button', { name: 'Add people' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add an agent' })).toBeNull()
    expect(screen.getByText('Sam Achebe')).toBeTruthy()
    expect(document.body.textContent).toContain('nobody can be added to it')
    expect(document.body.textContent).not.toContain('can add people')
  })

  it('offers Add people to every member, listing the organisation’s people but those already in it', () => {
    h.reads.getConversationMembers = { data: members({ role: 'MEMBER' }), error: null }
    h.reads.getOrgPeopleToChoose = { data: { people: [
      { id: 'sam', name: 'Sam Achebe', avatarUrl: null }, { id: 'mia', name: 'Mia Kovac', avatarUrl: null }, { id: 'leo', name: 'Leo Brandt', avatarUrl: null },
    ], more: false }, error: null }
    panel('mia')
    const add = screen.getByRole('button', { name: 'Add people' })
    expect(add.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(add)
    expect(screen.getByRole('button', { name: 'Leo Brandt' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sam Achebe' })).toBeNull()
  })

  it('says a read that is final in its own words in place of the list', () => {
    h.reads.getConversationMembers = { data: undefined, error: Object.assign(new Error("This conversation has no members of its own."), { statusCode: 404 }) }
    panel()
    expect(screen.getByText(/no members of its own/)).toBeTruthy()
  })

  it('names the lead as the lead and offers nothing on it, even once it has a member row (a people-only conversation’s first agent)', () => {
    const lead = { id: 'm4', kind: 'agent' as const, whoId: 'kernel', name: 'Kernel', avatarUrl: null, role: 'MEMBER' as const, joinedAt: '2026-11-27T09:03:00.000Z', addedById: 'sam' }
    h.reads.getConversationMembers = { data: members({ members: [...members().members, lead] }), error: null }
    panel()
    const agents = within(screen.getByRole('list', { name: 'Agents' })).getAllByTestId('member-row').map(r => r.textContent)
    expect(agents).toEqual(['ScoutAdded by Mia Kovac', 'KernelLead · decides who answers'])
    expect(screen.queryByRole('button', { name: 'Kernel: actions' })).toBeNull()
  })

  it('closes a row’s menu on Escape and keeps Members open; a second Escape goes back', () => {
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Mia Kovac: actions' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Agents answer only when mentioned', () => {
  it('is an admin’s to change, its state from the header', async () => {
    h.reads.getConversationMembers = { data: members(), error: null }
    render(<MembersPanel conversationId="c1" title="t" header={{ ...header, agentsAnswerOnlyWhenMentioned: false }} leadId="kernel" me="sam" onClose={onClose} onLeft={onLeft} />)
    const sw = screen.getByRole('switch', { name: 'Agents answer only when mentioned' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('Off: the lead decides which agent answers each message')).toBeTruthy()
    fireEvent.click(sw)
    await waitFor(() => expect(h.mention).toHaveBeenCalledWith({ conversationId: 'c1', on: true }))
  })

  it('is refused to a member, with the reason, and changes nothing', () => {
    h.reads.getConversationMembers = { data: members({ role: 'MEMBER' }), error: null }
    render(<MembersPanel conversationId="c1" title="t" header={{ ...header, role: 'MEMBER', agentsAnswerOnlyWhenMentioned: true }} leadId="kernel" me="mia" onClose={onClose} onLeft={onLeft} />)
    const sw = screen.getByRole('switch', { name: 'Agents answer only when mentioned' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(sw.getAttribute('aria-disabled')).toBe('true')
    expect(screen.getAllByText('Only admins can change this').length).toBeGreaterThan(0)
    fireEvent.click(sw)
    expect(h.mention).not.toHaveBeenCalled()
  })

  it('says why a change failed, in the dialog', async () => {
    h.reads.getConversationMembers = { data: members(), error: null }
    h.mention.mockRejectedValueOnce(Object.assign(new Error('Only admins change this. Nothing was changed.'), { statusCode: 403 }))
    render(<MembersPanel conversationId="c1" title="t" header={{ ...header, agentsAnswerOnlyWhenMentioned: false }} leadId="kernel" me="sam" onClose={onClose} onLeft={onLeft} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Agents answer only when mentioned' }))
    expect(await screen.findByText('The setting was not changed')).toBeTruthy()
  })

  it('is not drawn while hq does not say its state', () => {
    h.reads.getConversationMembers = { data: members(), error: null }
    panel()
    expect(screen.queryByTestId('mention-switch')).toBeNull()
  })
})
