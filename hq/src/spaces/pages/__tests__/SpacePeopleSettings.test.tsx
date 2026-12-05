// @vitest-environment jsdom
/** A space's People and Settings (spaces-screens.md N16, N17, §6; spaces.md S8, S9a, S12). */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { PRIYA, SAM, memberView, orgAdminView } from './spaceFixtures'

type Read = { data?: unknown; error?: unknown; isLoading?: boolean }
const h = vi.hoisted(() => ({
  reads: {} as Record<string, Read>,
  role: 'MEMBER' as string,
  calls: [] as Array<[string, unknown]>,
  fail: null as Error | null,
  toasts: [] as string[],
}))

vi.mock('wasp/client/operations', () => {
  const action = (name: string) => async (args: unknown) => {
    h.calls.push([name, args])
    if (h.fail) throw h.fail
    return { key: (args as { key?: string }).key ?? 'finance' }
  }
  return {
    useQuery: (q: string, _args?: unknown, opts?: { enabled?: boolean }) => {
      const r: Read = q === 'getUserSettings' ? { data: { role: h.role } } : opts?.enabled === false ? {} : h.reads[q] ?? {}
      return { data: r.data, error: r.error ?? null, isLoading: !!r.isLoading, dataUpdatedAt: Date.now(), refetch: vi.fn() }
    },
    useAction: (a: string) => action(a),
    getSpacePeople: 'getSpacePeople', getUserSettings: 'getUserSettings', getExecutionSites: 'getExecutionSites',
    getOrgPeopleToChoose: 'getOrgPeopleToChoose', getSpacesWithNoAdmin: 'getSpacesWithNoAdmin',
    addSpaceMember: 'addSpaceMember', setSpaceMemberRole: 'setSpaceMemberRole', removeSpaceMember: 'removeSpaceMember',
    updateSpace: 'updateSpace', changeSpaceKey: 'changeSpaceKey', appointSpaceAdmin: 'appointSpaceAdmin',
  }
})
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u-sam' } }) }))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()),
  // ui's own lucide-react resolves another React here; the search box is not what these tests are about.
  SearchField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))
vi.mock('@agenthix/ui/attention', async (importOriginal) => ({
  ...(await importOriginal<object>()), toast: (words: string) => { h.toasts.push(words) },
}))
vi.mock('../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => <span /> }))

import { SpacePeopleBody } from '../SpacePeoplePage'
import { SpaceSettingsBody } from '../SpaceSettingsPage'

const people = (youAreAdmin: boolean, list = [{ ...SAM, role: 'ADMIN' }, { ...PRIYA, role: 'MEMBER' }]) =>
  ({ data: { spaceId: 's-fin', people: list, youAreAdmin } })
const wrap = (el: React.ReactNode) => render(<MemoryRouter>{el}</MemoryRouter>)
const rows = () => screen.getAllByTestId('space-person').map(r => r.textContent)

beforeEach(() => {
  h.reads = { getOrgPeopleToChoose: { data: { people: [{ id: 'u-jo', name: 'Jo', avatarUrl: null }], more: false } } }
  h.role = 'MEMBER'; h.calls = []; h.fail = null; h.toasts = []
})
afterEach(cleanup)

describe('People (N16) @SC-2304', () => {
  it('lists members, admins first, says once that it gives nothing in a project, and gives a member no controls', () => {
    h.reads.getSpacePeople = people(false)
    wrap(<SpacePeopleBody view={memberView()} />)
    expect(rows()).toEqual(['SamAdmin', 'PriyaMember'])
    expect(screen.getAllByText(/gives nothing inside a project/)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Add someone|Remove|Make/ })).toBeNull()
  })

  it('refuses removing or demoting the last admin before the press, in N16’s words @SC-2305', async () => {
    h.reads.getSpacePeople = people(true)
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    // Before any press, its description (the tooltip's words) gives the reason only. Sam's own row reads Leave.
    const leave = screen.getByRole('button', { name: 'Leave' })
    const describedBy = document.getElementById(leave.getAttribute('aria-describedby') ?? '')
    expect(describedBy?.textContent).toBe('Finance needs at least one admin. Make someone else an admin first.')
    fireEvent.click(leave)
    expect((await screen.findByTestId('attention-text')).textContent).toBe('Finance needs at least one admin. Make someone else an admin first. Nothing was changed.')
    expect(h.calls).toEqual([])
  })

  it('lets an admin make someone an admin, and says hq’s refusal when it comes', async () => {
    h.reads.getSpacePeople = people(true)
    h.fail = Object.assign(new Error('Not demoted: Finance needs at least one admin.'), { statusCode: 400 })
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    fireEvent.click(screen.getByRole('button', { name: 'Make admin' }))
    await waitFor(() => expect(h.calls).toEqual([['setSpaceMemberRole', { spaceId: 's-fin', userId: 'u-priya', role: 'ADMIN' }]]))
    expect((await screen.findByTestId('attention-text')).textContent).toMatch(/Finance needs at least one admin/)
  })

  it('adds anyone in the organisation as a member', async () => {
    h.reads.getSpacePeople = people(true)
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add someone' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Jo' }))
    await waitFor(() => expect(h.calls).toEqual([['addSpaceMember', { spaceId: 's-fin', userId: 'u-jo' }]]))
  })

  it('keeps Add someone open after a pick: the search clears, it says who was added, and Done closes it', async () => {
    h.reads.getOrgPeopleToChoose = { data: { people: [{ id: 'u-jo', name: 'Jo', avatarUrl: null }, { id: 'u-lee', name: 'Lee', avatarUrl: null }], more: false } }
    h.reads.getSpacePeople = people(true)
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add someone' }))
    fireEvent.change(screen.getByLabelText('Find someone'), { target: { value: 'Jo' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Jo' }))
    await screen.findByText('Jo is now in Finance.')
    expect((screen.getByLabelText('Find someone') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText('Nobody by that name.')).toBeNull()
    // Jo is not offered twice while the list behind is read again; Lee still is.
    expect(screen.queryByRole('button', { name: 'Jo' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Lee' }))
    await screen.findByText('Jo and Lee are now in Finance.')
    expect(h.calls).toEqual([['addSpaceMember', { spaceId: 's-fin', userId: 'u-jo' }], ['addSpaceMember', { spaceId: 's-fin', userId: 'u-lee' }]])
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByLabelText('Find someone')).toBeNull()
  })

  it('offers someone again when adding them failed, and says the failure with Try again', async () => {
    h.reads.getSpacePeople = people(true)
    h.fail = new Error('down')
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add someone' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Jo' }))
    expect(await screen.findByText('Jo was not added')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText(/now in Finance/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Jo' })).toBeTruthy()
  })

  it('confirms before removing, then removes', async () => {
    h.reads.getSpacePeople = people(true, [{ ...SAM, role: 'ADMIN' }, { ...PRIYA, role: 'ADMIN' }])
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.getByText('Remove Priya from Finance?')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' }).at(-1)!)
    await waitFor(() => expect(h.calls).toEqual([['removeSpaceMember', { spaceId: 's-fin', userId: 'u-priya' }]]))
  })

  it('reads Leave on the viewer’s own row, and its confirm speaks to them', async () => {
    h.reads.getSpacePeople = people(true, [{ ...SAM, role: 'ADMIN' }, { ...PRIYA, role: 'ADMIN' }])
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    expect(screen.getAllByRole('button', { name: /^(Remove|Leave)$/ }).map(b => b.textContent)).toEqual(['Leave', 'Remove'])
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(screen.getByText('Leave Finance?')).toBeTruthy()
    expect(screen.getByText(/^You stay in every project you are in\./)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Leave' }).at(-1)!)
    await waitFor(() => expect(h.calls).toEqual([['removeSpaceMember', { spaceId: 's-fin', userId: 'u-sam' }]]))
  })

  it('draws the row’s buttons at full size, 44 px to tap on a phone', () => {
    h.reads.getSpacePeople = people(true)
    wrap(<SpacePeopleBody view={memberView('ADMIN')} />)
    for (const b of screen.getAllByRole('button', { name: /^(Make admin|Make member|Remove|Leave)$/ })) {
      expect(b.className).toMatch(/max-sm:min-h-11/)
    }
  })

  it('says a failed read with Try again @SC-2321', () => {
    h.reads.getSpacePeople = { error: new Error('down') }
    wrap(<SpacePeopleBody view={memberView()} />)
    expect(screen.getByText("Finance's people could not be read")).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('Settings (N17) @SC-2306', () => {
  it('lets the space’s admins change name, description and default site', async () => {
    wrap(<SpaceSettingsBody view={memberView('ADMIN')} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Finance team' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.calls).toEqual([['updateSpace', { spaceId: 's-fin', name: 'Finance team', description: 'Money in and out' }]]))
    expect(screen.queryByLabelText('Key')).toBeNull()
  })

  it('never moves or clears the default site on a rename, even while the sites are unread', async () => {
    wrap(<SpaceSettingsBody view={{ ...memberView('ADMIN'), defaultSiteId: 'row-tokyo' }} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Finance team' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.calls).toEqual([['updateSpace', { spaceId: 's-fin', name: 'Finance team', description: 'Money in and out' }]]))
  })

  it('sends the site the admin chose, as its installation id', async () => {
    h.reads.getExecutionSites = { data: [{ id: 'row-tokyo', siteId: 'site-tokyo', label: 'Tokyo', status: 'ACTIVE', isDefault: false }] }
    wrap(<SpaceSettingsBody view={memberView('ADMIN')} />)
    fireEvent.change(screen.getByLabelText('Default site'), { target: { value: 'site-tokyo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.calls).toEqual([['updateSpace', { spaceId: 's-fin', name: 'Finance', description: 'Money in and out', siteId: 'site-tokyo' }]]))
  })

  it('says the sites could not be read, with Try again, rather than offering only HQ\'s default site; a rename still sends no site (usability round 1)', async () => {
    h.reads.getExecutionSites = { error: new Error('network') }
    wrap(<SpaceSettingsBody view={memberView('ADMIN')} />)
    expect(screen.getByText('The sites could not be read')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByRole('option', { name: "HQ's default site" })).toBeNull()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Finance team' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.calls).toEqual([['updateSpace', { spaceId: 's-fin', name: 'Finance team', description: 'Money in and out' }]]))
  })

  it("tells a member the sites could not be read, not '…' for ever, when the space has a default site", () => {
    h.reads.getExecutionSites = { error: new Error('network') }
    wrap(<SpaceSettingsBody view={{ ...memberView('MEMBER'), defaultSiteId: 'row-tokyo' }} />)
    expect(screen.getByText('The sites could not be read')).toBeTruthy()
    expect(screen.queryByText('…')).toBeNull()
  })

  it('lets members read it and change nothing', () => {
    wrap(<SpaceSettingsBody view={memberView('MEMBER')} />)
    expect(screen.getByText('Its admins change these.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('gives an org admin outside it the key and, with no admin, appointing one', async () => {
    h.role = 'ADMIN'
    wrap(<SpaceSettingsBody view={orgAdminView([])} />)
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'General' } })
    expect(screen.getByText(/kept for the spaces hq makes itself/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Jo/ }))
    await waitFor(() => expect(h.calls).toEqual([['appointSpaceAdmin', { spaceId: 's-fin', userId: 'u-jo' }]]))
  })

  it('names the key once: its field, with no heading of the same word above it', () => {
    h.role = 'ADMIN'
    wrap(<SpaceSettingsBody view={orgAdminView()} />)
    expect(screen.getByLabelText('Key')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Key' })).toBeNull()
    expect(within(screen.getByRole('form', { name: 'Space key' })).getAllByText('Key')).toHaveLength(1)
  })

  it('refuses a taken key under the key field, with no Try again; editing the key clears it @SC-2321 @SC-2306', async () => {
    h.role = 'ADMIN'
    h.fail = Object.assign(new Error('taken'), { statusCode: 409 })
    wrap(<SpaceSettingsBody view={orgAdminView([])} />)
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'ops' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change key' }))
    await screen.findByText('The key "ops" is already in use by another space. Choose a different key.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect((screen.getByLabelText('Key') as HTMLInputElement).value).toBe('ops')
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'ops2' } })
    expect(screen.queryByText(/already in use/)).toBeNull()
  })

  it('offers appointing by which spaces hq says have no admin, to an org admin who is a member too (S8)', () => {
    h.role = 'ADMIN'
    h.reads.getSpacesWithNoAdmin = { data: [{ id: 's-fin', name: 'Finance', key: 'finance' }] }
    wrap(<SpaceSettingsBody view={{ ...memberView('MEMBER'), admins: [] }} />)
    expect(screen.getByRole('region', { name: 'Appoint an admin' })).toBeTruthy()
    cleanup()
    h.reads.getSpacesWithNoAdmin = { data: [] }
    wrap(<SpaceSettingsBody view={orgAdminView([])} />)
    expect(screen.queryByRole('region', { name: 'Appoint an admin' })).toBeNull()
  })

  it('never offers appointing to anyone but an org admin, even a space with none', () => {
    h.reads.getSpacesWithNoAdmin = { data: [{ id: 's-fin', name: 'Finance', key: 'finance' }] }
    for (const view of [{ ...memberView('ADMIN'), admins: [] }, { ...memberView('MEMBER'), admins: [] }]) {
      wrap(<SpaceSettingsBody view={view} />)
      expect(screen.queryByRole('region', { name: 'Appoint an admin' })).toBeNull()
      expect(document.body.textContent).not.toMatch(/no admin/i)
      cleanup()
    }
  })

  it('puts No admin first, and says who was appointed, since Settings does not list its admins', async () => {
    h.role = 'ADMIN'
    wrap(<SpaceSettingsBody view={orgAdminView([])} />)
    const appoint = screen.getByRole('region', { name: 'Appoint an admin' })
    const key = screen.getByRole('form', { name: 'Space key' })
    expect(appoint.compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Jo/ }))
    await waitFor(() => expect(h.toasts).toEqual(["Jo is now Finance's admin"]))
  })

  it('says a failed appointment with Try again, and no toast', async () => {
    h.role = 'ADMIN'
    h.fail = new Error('down')
    wrap(<SpaceSettingsBody view={orgAdminView([])} />)
    fireEvent.click(screen.getByRole('button', { name: /Jo/ }))
    expect(await screen.findByText('Jo was not appointed')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(h.toasts).toEqual([])
  })

  it('offers an org admin no appointing while the space has an admin', () => {
    h.role = 'ADMIN'
    wrap(<SpaceSettingsBody view={orgAdminView()} />)
    expect(screen.queryByText('No admin')).toBeNull()
    expect(screen.getByLabelText('Key')).toBeTruthy()
  })
})
