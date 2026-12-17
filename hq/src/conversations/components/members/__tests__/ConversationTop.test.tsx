// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ConversationHeaderView } from '@agenthix/core'

vi.mock('../../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: ({ name }: { name: string }) => <i data-testid="face">{name}</i> }))
vi.mock('../../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: ({ person }: { person: { name: string } }) => <i data-testid="face">{person.name}</i> }))
vi.mock('../../../../agents/profile/AgentProfileCard', () => ({ AgentProfileTrigger: ({ children }: { children: React.ReactNode }) => <b data-testid="profile">{children}</b> }))

import { ConversationTop } from '../ConversationTop'
import { ConversationMenu } from '../../ConversationMenu'

afterEach(cleanup)

const header = (over: Partial<ConversationHeaderView> = {}): ConversationHeaderView => ({
  title: 'Launch timing', home: { kind: 'project', projectId: 'p1', name: 'Storefront' },
  others: [{ kind: 'person', id: 'mia', name: 'Mia', avatarUrl: null }, { kind: 'agent', id: 'kernel', name: 'Kernel', avatarUrl: null }, { kind: 'agent', id: 'scout', name: 'Scout', avatarUrl: null }],
  peopleOnly: false, role: 'MEMBER', mayChangeHome: false, counts: { artefacts: 0, photosAndFiles: 0 }, ...over,
})
const kernel = { id: 'kernel', name: 'Kernel', handle: 'kernel', avatarUrl: null }

describe('the header every conversation shares @SC-shared-header @SC-2278', () => {
  it('shows the title, where and with whom, and the first two others as its picture', () => {
    render(<ConversationTop header={header()} title="old" agent={kernel} tools={null} />)
    expect(screen.getByTestId('conversation-header-title').textContent).toBe('Launch timing')
    expect(screen.getByTestId('conversation-header-line').textContent).toBe('Storefront · Mia, Kernel and Scout')
    expect(screen.getAllByTestId('face').map(f => f.textContent)).toEqual(['Mia', 'Kernel'])
    expect(screen.queryByTestId('profile')).toBeNull()
  })

  it('in a direct chat with an agent, shows its picture, which opens its profile', () => {
    render(<ConversationTop header={header({ home: { kind: 'space', personId: 'me', name: 'Sam', yours: true }, others: [header().others[1]!] })} title="" agent={kernel} tools={null} />)
    expect(screen.getByTestId('conversation-header-line').textContent).toBe('Your space · Kernel')
    expect(screen.getByTestId('profile').textContent).toBe('Kernel')
  })

  it('stands in with the conversation’s own title and agent until its read came back', () => {
    render(<ConversationTop header={undefined} title="Budget" agent={kernel} tools={null} />)
    expect(screen.getByTestId('conversation-header-title').textContent).toBe('Budget')
    expect(screen.getByTestId('conversation-header-line').textContent).toBe('Kernel')
  })
})

describe('⋯’s Members and Change home', () => {
  it('lists Members after Photos and files and Change home after Rename', () => {
    const members = vi.fn()
    const home = vi.fn()
    render(<ConversationMenu busy={false} photosAndFiles={{ count: 2, onOpen: () => {} }} onMembers={members} onRename={() => {}} onChangeHome={home} />)
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    expect(screen.getAllByRole('menuitem').map(i => i.querySelector('span:not([aria-hidden]) > span')?.textContent)).toEqual(['Photos and files', 'Members', 'Rename', 'Change home'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change home' }))
    expect(home).toHaveBeenCalled()
  })
})
