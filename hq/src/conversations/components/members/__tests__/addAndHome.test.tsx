// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AddPersonFacts, HomeChoices } from '@agenthix/core'

type Read = { data: unknown; error: unknown; isLoading?: boolean }
const h = vi.hoisted(() => ({ reads: {} as Record<string, Read>, add: vi.fn(), change: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getAddPersonFacts: 'getAddPersonFacts', getHomeChoices: 'getHomeChoices', getOrgPeopleToChoose: 'getOrgPeopleToChoose',
  addConversationMember: (a: unknown) => h.add(a),
  changeConversationHome: (a: unknown) => h.change(a),
  useQuery: (q: string, _args: unknown, opts?: { enabled?: boolean }) =>
    opts?.enabled === false ? { data: undefined, error: null, isLoading: false } : (h.reads[q] ?? { data: undefined, error: null, isLoading: true }),
}))
vi.mock('../../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => <i /> }))
// The ui package's search field draws ui's own copy of its icons, which a test of hq cannot render.
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()),
  SearchField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))

import { AddPersonDialog } from '../AddPersonDialog'
import { ChangeHomeDialog } from '../ChangeHomeDialog'

const facts = (over: Partial<AddPersonFacts> = {}): AddPersonFacts => ({
  alreadyIn: false, leftOrganisation: false, wontSee: [], onlyYouRead: false, answersUsedYourMemory: false, homeIsAPersonsSpace: false, ...over,
})
const leo = { userId: 'leo', name: 'Leo', avatarUrl: null }
const onClose = vi.fn()
const onMoveHome = vi.fn()
const toAdd = (people = [leo, { userId: 'mia', name: 'Mia', avatarUrl: null }], more = false) => ({
  query: { data: { people: [], more }, error: null } as never, people, more, search: '', setSearch: () => {},
})
const dialog = (title = 'Launch timing') => render(
  <AddPersonDialog conversationId="c1" title={title} people={toAdd()} agentName="Kernel" onMoveHome={onMoveHome} onClose={onClose} />,
)

beforeEach(() => {
  h.reads = {}
  h.add.mockReset().mockResolvedValue({ conversationId: 'c1', affected: ['leo'], promotedPersonId: null, homePassedTo: null })
  h.change.mockReset().mockResolvedValue({ conversationId: 'c1', home: { kind: 'project', projectId: 'p2', name: 'Payments' }, changed: true })
  onClose.mockReset()
  onMoveHome.mockReset()
})
afterEach(cleanup)

describe('Adding someone @SC-shared-joining @SC-2275 @SC-2276', () => {
  it('says what they will not see before Add, then adds them', async () => {
    h.reads.getAddPersonFacts = { data: facts({ wontSee: [{ place: 'project:p1', kind: 'project', name: 'Storefront', earlierMessages: 9 }] }), error: null }
    dialog()
    fireEvent.click(screen.getByRole('button', { name: 'Leo' }))
    expect(screen.getByText('Add Leo to “Launch timing”?')).toBeTruthy()
    expect(screen.getByText(/Leo won't see 9 earlier messages from Storefront/)).toBeTruthy()
    expect(screen.getByText('Only places you can access are counted.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add Leo' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(h.add).toHaveBeenCalledWith({ conversationId: 'c1', personId: 'leo' })
  })

  it('warns about memory in a conversation only you read, and offers moving it to a project', () => {
    h.reads.getAddPersonFacts = { data: facts({ onlyYouRead: true, answersUsedYourMemory: true, homeIsAPersonsSpace: true, offerHomeChange: true }), error: null }
    dialog('Pricing ideas')
    fireEvent.click(screen.getByRole('button', { name: 'Mia' }))
    expect(screen.getByText('Mia will see the earlier messages, including answers that used what Kernel remembers about you.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Move to a project…' }))
    expect(onMoveHome).toHaveBeenCalled()
  })

  it('says in the dialog that someone who left the organisation meanwhile was not added, and offers no Add', async () => {
    h.reads.getAddPersonFacts = { data: facts(), error: null }
    h.add.mockRejectedValue(Object.assign(new Error('They are no longer in the organisation, so they cannot be added. Nothing was changed.'), { statusCode: 409 }))
    dialog()
    fireEvent.click(screen.getByRole('button', { name: 'Leo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Leo' }))
    expect((await screen.findByTestId('add-refused')).textContent).toContain('no longer in the organisation')
    expect(screen.queryByRole('button', { name: 'Add Leo' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('opens the dialog that says why when the add did not reach hq', async () => {
    h.reads.getAddPersonFacts = { data: facts(), error: null }
    h.add.mockRejectedValue(new Error('Failed to fetch'))
    dialog()
    fireEvent.click(screen.getByRole('button', { name: 'Leo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Leo' }))
    expect(await screen.findByText('Leo was not added')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add Leo' })).toBeTruthy()
  })
})

describe('Change home @SC-shared-home', () => {
  const choices: HomeChoices = {
    current: { kind: 'project', projectId: 'p1', name: 'Storefront' }, mayChange: true,
    projects: [{ projectId: 'p2', name: 'Payments', key: 'PAY' }], ownSpace: true,
  }

  it('offers the current home, the projects they work in and their own space, and moves it', async () => {
    h.reads.getHomeChoices = { data: choices, error: null }
    render(<ChangeHomeDialog conversationId="c1" onClose={onClose} />)
    // Each project row starts with its picture's initial.
    expect(screen.getAllByRole('radio').map(r => r.textContent)).toEqual(['SStorefrontCurrent home', 'PPayments', 'Your spaceOnly you'])
    expect((screen.getByRole('button', { name: 'Change home' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Payments/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Change home' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(h.change).toHaveBeenCalledWith({ conversationId: 'c1', to: { kind: 'project', projectId: 'p2' } })
  })

  it('keeps the dialog and says why when the change was refused', async () => {
    h.reads.getHomeChoices = { data: choices, error: null }
    h.change.mockRejectedValue(Object.assign(new Error('A conversation can be moved only to a project you work in. Nothing was changed.'), { statusCode: 403 }))
    render(<ChangeHomeDialog conversationId="c1" onClose={onClose} />)
    fireEvent.click(screen.getByRole('radio', { name: /Your space/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Change home' }))
    expect(await screen.findByText('The home was not changed')).toBeTruthy()
    expect(h.change).toHaveBeenCalledWith({ conversationId: 'c1', to: { kind: 'space' } })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('the people to choose from, read from hq', () => {
  it('says not everyone is listed when hq cut the list, until the person searches', () => {
    render(<AddPersonDialog conversationId="c1" title="Launch timing" people={toAdd([leo], true)} agentName="Kernel" onClose={onClose} />)
    expect(screen.getByText('Not everyone is listed: search to find more.')).toBeTruthy()
  })
})
