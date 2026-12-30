// @vitest-environment jsdom
// New project: which spaces it offers, and what it sends for each. Its sites, its key, its refusals and failures, and
// its states are in NewProjectDialogSites.test.tsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'

vi.mock('wasp/client/operations', () => import('./newProjectFakes').then((m) => m.operations))
vi.mock('react-router', () => import('./newProjectFakes').then((m) => m.router))

import { NewProjectDialog, newProjectFields } from '../NewProjectDialog'
import { newProjectSpaces, startingSpace } from '../newProjectSpaces'
import { h, SPACES, TWO_SITES, setup, name, create, space, resetFakes } from './newProjectFakes'

function show(spaceId?: string, onClose = vi.fn()) {
  render(<NewProjectDialog open onClose={onClose} spaceId={spaceId} />)
  return onClose
}

beforeEach(resetFakes)
afterEach(cleanup)

describe('which spaces New project offers (N14, D1.15) @SC-2307', () => {
  it('offers the team spaces the person administers and their own space, never one they are only in or not in', () => {
    expect(newProjectSpaces(SPACES as never).map(c => c.name)).toEqual(['Finance', 'General', 'Your space'])
  })

  it('starts on the space it was opened from, else the first team space, else their own space; never another for one it may not use', () => {
    const choices = newProjectSpaces(SPACES as never)
    expect(startingSpace(choices, 'gen')?.name).toBe('General')
    expect(startingSpace(choices, 'shop')).toBeUndefined()
    expect(startingSpace(choices, undefined)?.name).toBe('Finance')
    expect(startingSpace(newProjectSpaces([SPACES[0]] as never), undefined)?.name).toBe('Your space')
  })

  it('draws the access choice, the site and billing only in a team space', () => {
    expect(newProjectFields({ personal: false, siteCount: 2, profileCount: 2, isOrgAdmin: true })).toEqual({ access: true, site: true, pickSite: true, billing: true })
    expect(newProjectFields({ personal: true, siteCount: 2, profileCount: 2, isOrgAdmin: true })).toEqual({ access: false, site: false, pickSite: false, billing: false })
    expect(newProjectFields({ personal: false, siteCount: 1, profileCount: 2, isOrgAdmin: false })).toEqual({ access: true, site: true, pickSite: false, billing: false })
    expect(newProjectFields({ personal: false, siteCount: 0, profileCount: 2, isOrgAdmin: false })).toEqual({ access: true, site: false, pickSite: false, billing: false })
  })
})

describe('New project, in a space (N14) @SC-2307', () => {
  it('opened from Finance: the hint names the space, private is chosen, and the project is made private in one call', async () => {
    const onClose = show('fin')
    expect(space().value).toBe('fin')
    expect(screen.getByText('Name it for what it does: Finance operations, not Finance.')).toBeTruthy()
    expect((screen.getByLabelText(/^Only its people/) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByLabelText(/^Everyone in Finance/)).toBeTruthy()
    expect(screen.getByLabelText(/^Everyone in the organisation/)).toBeTruthy()
    expect(screen.getByText('You become its first admin and only member.')).toBeTruthy()
    name(' Finance operations ')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith({ name: 'Finance operations', description: undefined, spaceId: 'fin', accessLevel: 'PRIVATE' }))
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/projects/FINOPS'))
    expect(onClose).toHaveBeenCalled()
  })

  it.each([['Everyone in Finance', 'SPACE'], ['Everyone in the organisation', 'OPEN']])('sends %s as %s', async (label, level) => {
    show('fin')
    fireEvent.click(screen.getByLabelText(new RegExp(`^${label}`)))
    name('Launch costing')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ accessLevel: level })))
  })

  it('sends the dates as days, and refuses a finish before the start under the field and at Create, without sending', async () => {
    show('fin')
    name('2027 audit')
    fireEvent.change(screen.getByLabelText('Starts (optional)'), { target: { value: '2027-05-01' } })
    fireEvent.change(screen.getByLabelText('Finishes (optional)'), { target: { value: '2027-02-01' } })
    const reason = 'The finish is before the start: a project finishes on or after 1 May 2027.'
    expect(screen.getByText(reason, { selector: 'p' })).toBeTruthy()
    // Create says why it cannot be pressed, even with the field scrolled out of view: a refused control (handler 11).
    const press = screen.getByRole('button', { name: 'Create project' })
    expect(press.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(press)
    expect(await screen.findByText('No project was made')).toBeTruthy()
    expect(screen.getByTestId('attention-text').textContent).toContain(reason)
    expect(h.shared).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.change(screen.getByLabelText('Finishes (optional)'), { target: { value: '2027-05-31' } })
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ startsOn: '2027-05-01', finishesOn: '2027-05-31' })))
  })

  it("chooses Your space: a personal project, with no access choice, site or billing @SC-1207", async () => {
    setup({ sites: TWO_SITES, role: 'ADMIN', profiles: [{ id: 'b1', name: 'A', isDefault: true }, { id: 'b2', name: 'B', isDefault: false }] })
    show('fin')
    fireEvent.change(space(), { target: { value: 'me' } })
    expect(screen.queryByText('Who can see its tasks')).toBeNull()
    expect(screen.queryByLabelText('Where it runs')).toBeNull()
    expect(screen.queryByLabelText('AI cost billed to')).toBeNull()
    expect(screen.getByText('Only you see it. Any agent can work in it for you.')).toBeTruthy()
    name('Conference talk')
    create()
    await waitFor(() => expect(h.personal).toHaveBeenCalledWith({ name: 'Conference talk', description: undefined }))
    expect(h.shared).not.toHaveBeenCalled()
  })

  it('a member who administers no team space is offered their own space and told whom to ask', () => {
    setup({ spaces: [SPACES[0], SPACES[2]] })
    show()
    // One space to make it in: said, not a select with one choice.
    expect(space().tagName).toBe('OUTPUT')
    expect(space().textContent).toBe('Your space')
    expect(screen.getByText(/A team space's projects are made by its admins/)).toBeTruthy()
  })

  it('a space the person chose and then stops administering is refused there, never swapped for another (usability review 2, Minor 1) @SC-2321', () => {
    const { rerender } = render(<NewProjectDialog open onClose={vi.fn()} />)
    fireEvent.change(space(), { target: { value: 'gen' } })
    name('Office move')
    h.q.getSpaces = { data: SPACES.map(r => (r.id === 'gen' ? { ...r, myRole: 'MEMBER', admins: [{ name: 'Jo' }] } : r)) }
    rerender(<NewProjectDialog open onClose={vi.fn()} />)
    expect(space().value).toBe('')
    expect(space().selectedOptions[0].text).toBe('General')
    expect(screen.getByText("Only General's admins create its projects. Ask Jo.", { selector: 'p' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create project' }).getAttribute('aria-disabled')).toBe('true')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Office move')
  })

  it("opened from a space the person no longer administers: refused there with whom to ask, and no other space is chosen for them (§6) @SC-2321", async () => {
    show('shop')
    expect(space().value).toBe('')
    expect((space().selectedOptions[0]).text).toBe('Shop')
    const reason = "Only Shop's admins create its projects. Ask Alex or Dana."
    expect(screen.getByText(reason, { selector: 'p' })).toBeTruthy()
    name('Stock count')
    const press = screen.getByRole('button', { name: 'Create project' })
    expect(press.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(press)
    expect(await screen.findByText('No project was made in Shop')).toBeTruthy()
    expect(screen.getByTestId('attention-text').textContent).toBe(`${reason} Nothing was changed.`)
    expect(h.shared).not.toHaveBeenCalled()
    expect(h.personal).not.toHaveBeenCalled()
    // The person may still choose a space they do administer, themselves.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.change(space(), { target: { value: 'fin' } })
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ name: 'Stock count', spaceId: 'fin' })))
  })

  it('opened from a space with no admin: says an organisation admin appoints one', () => {
    setup({ spaces: [...SPACES, { id: 'ops', key: 'ops', name: 'Operations', kind: 'TEAM', myRole: 'MEMBER', admins: [] }] })
    show('ops')
    expect(screen.getByText("Only Operations's admins create its projects. Ask an organisation admin.", { selector: 'p' })).toBeTruthy()
  })
})
