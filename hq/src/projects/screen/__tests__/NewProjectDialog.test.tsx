// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'

type Q = { data?: unknown; isLoading?: boolean; error?: unknown }
const h = vi.hoisted(() => ({
  personal: vi.fn(), shared: vi.fn(), navigate: vi.fn(),
  q: {} as Record<string, Q>, spaceArgs: [] as unknown[],
}))
vi.mock('wasp/client/operations', () => ({
  createPersonalProject: 'createPersonalProject',
  createProject: 'createProject',
  getSpaces: 'getSpaces', getSpace: 'getSpace', getExecutionSites: 'getExecutionSites',
  getBillingProfileChoices: 'getBillingProfileChoices', getUserSettings: 'getUserSettings', getProjects: 'getProjects',
  useAction: (op: string) => (op === 'createPersonalProject' ? h.personal : h.shared),
  useQuery: (op: string, args: unknown) => {
    if (op === 'getSpace') h.spaceArgs.push(args)
    return { refetch: vi.fn(), dataUpdatedAt: 1, ...(h.q[op] ?? { data: undefined }) }
  },
}))
vi.mock('react-router', () => ({ useNavigate: () => h.navigate }))

import { NewProjectDialog, newProjectFields } from '../NewProjectDialog'
import { newProjectSpaces, startingSpace } from '../newProjectSpaces'

const SPACES = [
  { id: 'me', key: 'person-u1', name: 'Dana', kind: 'PERSON', myRole: null },
  { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', myRole: 'ADMIN' },
  { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', myRole: 'MEMBER', admins: [{ name: 'Alex' }, { name: 'Dana' }] },
  { id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', myRole: null },
  { id: 'gen', key: 'general', name: 'General', kind: 'TEAM', myRole: 'ADMIN' },
]
// As getExecutionSites sends them: HQ's own site already tagged (displaySiteName).
const ONE_SITE = [{ id: 'r1', siteId: 's1', label: "fernhill-hq · HQ's site", status: 'ONLINE', isDefault: true }]
const TWO_SITES = [{ id: 'r2', siteId: 's2', label: 'build-box', status: 'ONLINE', isDefault: false }, ...ONE_SITE]

function setup(o: { spaces?: unknown; spacesError?: unknown; sites?: unknown; profiles?: unknown; role?: string; spaceDefault?: string | null } = {}) {
  h.q = {
    getSpaces: o.spacesError ? { data: undefined, error: o.spacesError } : { data: o.spaces ?? SPACES },
    getExecutionSites: { data: o.sites ?? ONE_SITE },
    getBillingProfileChoices: { data: o.profiles ?? [{ id: 'b1', name: 'Fernhill', isDefault: true }] },
    getUserSettings: { data: { role: o.role ?? 'MEMBER' } },
    getProjects: { data: [] },
    getSpace: { data: { defaultSiteId: o.spaceDefault ?? null } },
  }
}
function show(spaceId?: string, onClose = vi.fn()) {
  render(<NewProjectDialog open onClose={onClose} spaceId={spaceId} />)
  return onClose
}
const name = (value: string) => fireEvent.change(screen.getByLabelText('Name'), { target: { value } })
const create = () => fireEvent.click(screen.getByRole('button', { name: 'Create project' }))
const space = () => screen.getByLabelText('Space') as HTMLSelectElement

beforeEach(() => {
  h.personal.mockReset().mockResolvedValue({ id: 'p1', key: 'TALK' })
  h.shared.mockReset().mockResolvedValue({ id: 'p2', key: 'FINOPS' })
  h.navigate.mockReset()
  h.spaceArgs = []
  setup()
})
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

  it("chooses Your space: a personal project, with no access choice, site or billing", async () => {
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

  it("with one site, says where it runs rather than offering a choice, tagged HQ's site once, and sends no site (N14)", async () => {
    show('fin')
    const site = screen.getByLabelText('Where it runs')
    expect(site.tagName).toBe('OUTPUT')
    expect(site.textContent).toBe("fernhill-hq · HQ's site")
    name('Finance operations')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalled())
    expect(h.shared.mock.calls[0][0]).not.toHaveProperty('siteId')
  })

  it("gives a team project's name no example that may be a project already", () => {
    show('fin')
    expect(screen.getByLabelText('Name').getAttribute('placeholder')).toBeNull()
  })

  it("with two sites, shows the space's default chosen and sends no site unless one is picked", async () => {
    setup({ sites: TWO_SITES, spaceDefault: 'r2' })
    show('fin')
    expect(h.spaceArgs).toContainEqual({ key: 'finance' })
    const site = screen.getByLabelText('Where it runs') as HTMLSelectElement
    expect(site.value).toBe('s2')
    expect(screen.getByText("build-box · Finance's default")).toBeTruthy()
    name('Finance operations')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalled())
    expect(h.shared.mock.calls[0][0]).not.toHaveProperty('siteId')
    fireEvent.change(site, { target: { value: 's1' } })
  })

  it('sends a site the person picked', async () => {
    setup({ sites: TWO_SITES })
    show('fin')
    fireEvent.change(screen.getByLabelText('Where it runs'), { target: { value: 's2' } })
    name('Finance operations')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ siteId: 's2' })))
  })

  it('lets the key follow the name until the person types in it, and sends only a typed key', async () => {
    show('fin')
    const key = screen.getByLabelText('Key') as HTMLInputElement
    name('Website')
    expect(key.value).not.toBe('')
    fireEvent.change(key, { target: { value: 'qrs' } })
    name('Website redesign')
    expect(key.value).toBe('QRS')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ key: 'QRS' })))
  })

  it("says the server's refusal, naming who holds the right, in a dialog with no Try again (a final answer), and keeps the form @SC-2321", async () => {
    h.shared.mockRejectedValueOnce(Object.assign(new Error("Only Finance's admins create its projects. Ask Sam or Priya. Nothing was changed."), { statusCode: 403 }))
    show('fin')
    name('Finance operations')
    create()
    expect((await screen.findByTestId('attention-text')).textContent).toContain('Ask Sam or Priya')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Finance operations')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('opened from nowhere, a space hq refuses at Create stays chosen with its reason, never swapped for another (N14a) @SC-2321', async () => {
    h.shared.mockImplementationOnce(async () => {
      // The person stopped administering Finance while the dialog was open: the spaces read again says so.
      h.q.getSpaces = { data: SPACES.map(r => (r.id === 'fin' ? { ...r, myRole: 'MEMBER', admins: [{ name: 'Sam' }] } : r)) }
      throw Object.assign(new Error("Only Finance's admins create its projects. Ask Sam. Nothing was changed."), { statusCode: 403 })
    })
    show()
    expect(space().value).toBe('fin')
    name('Finance operations')
    create()
    await screen.findByTestId('attention-text')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(space().value).toBe('')
    expect(space().selectedOptions[0].text).toBe('Finance')
    expect(screen.getByText("Only Finance's admins create its projects. Ask Sam.", { selector: 'p' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create project' }).getAttribute('aria-disabled')).toBe('true')
    expect(h.shared).toHaveBeenCalledTimes(1)
  })

  it('says a failure that may pass with Try again, which makes it @SC-2321', async () => {
    h.shared.mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { statusCode: 503 }))
    show('fin')
    name('Finance operations')
    create()
    await screen.findByTestId('attention-text')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(h.shared).toHaveBeenCalledTimes(2))
    expect(h.navigate).toHaveBeenCalledWith('/projects/FINOPS')
  })

  it('while the spaces load, the space says Loading and Create waits', () => {
    h.q.getSpaces = { data: undefined, isLoading: true }
    show('fin')
    expect(space().disabled).toBe(true)
    name('Finance operations')
    expect((screen.getByRole('button', { name: 'Create project' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('opened from Your space (by the flag or by its id), starts on a personal project: no access choice, never joinable', async () => {
    render(<NewProjectDialog open onClose={vi.fn()} yourSpace />)
    expect(space().value).toBe('me')
    expect(screen.queryByText('Who can see its tasks')).toBeNull()
    name('Conference talk')
    create()
    await waitFor(() => expect(h.personal).toHaveBeenCalledWith({ name: 'Conference talk', description: undefined }))
    cleanup()
    show('me')
    expect(space().value).toBe('me')
  })

  it('keeps Cancel and Create project in the footer under the scrolling fields, and Create submits the form there', async () => {
    show('fin')
    const footer = screen.getByTestId('modal-footer')
    const createButton = screen.getByRole('button', { name: 'Create project' })
    expect(footer.contains(createButton)).toBe(true)
    expect(footer.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(true)
    expect(footer.contains(screen.getByLabelText('Name'))).toBe(false)
    name('Vendor review')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ name: 'Vendor review', spaceId: 'fin' })))
  })

  it('draws nothing while closed', () => {
    render(<NewProjectDialog open={false} onClose={vi.fn()} />)
    expect(screen.queryByText('New project')).toBeNull()
  })
})
