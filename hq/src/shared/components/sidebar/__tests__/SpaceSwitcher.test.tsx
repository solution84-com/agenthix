// @vitest-environment jsdom
/**
 * A space's menu beside the rail (N4, N5) and its switcher (N6, N7, §6): the name ▾ opens Pinned then Recent, All
 * spaces at the foot, a pin on each team space's row; loading, failed and empty states; on a phone the switcher is the
 * drawer's second layer, its pins always shown.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

const reads = vi.hoisted(() => ({
  spaces: {} as { data?: unknown; error?: Error | null },
  pins: {} as { data?: unknown; error?: Error | null },
  refetch: vi.fn(),
  pressed: [] as [string, unknown][],
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getSpaces: 'getSpaces', getProjects: 'getProjects', getPins: 'getPins', getProjectSpaces: 'getProjectSpaces',
  pinItem: 'pinItem', unpinItem: 'unpinItem',
  useQuery: (q: string) => q === 'getSpaces'
    ? { data: reads.spaces.data, error: reads.spaces.error ?? null, refetch: reads.refetch }
    : q === 'getPins'
      ? { data: reads.pins.data, error: reads.pins.error ?? null, dataUpdatedAt: 0, refetch: vi.fn() }
      : { data: undefined, error: null, refetch: vi.fn() },
  useAction: (a: string) => async (args: unknown) => { reads.pressed.push([a, args]) },
}))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { ProjectMenu } from '../ProjectMenu'
import { ProjectDrawer } from '../ProjectDrawer'
import { spaceNavOf } from '../spaceNav'

const spaces = [
  { id: 'own', key: 'person-u1', name: 'Dana', kind: 'PERSON', myRole: null, myProjectCount: 1 },
  { id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', myRole: null },
  { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', myRole: 'ADMIN', myProjectCount: 0 },
  { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', myRole: null, myProjectCount: 1 },
]
const member = spaceNavOf({ id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', sections: ['overview', 'projects', 'people', 'settings'] }, 'projects')

function Where() {
  const { pathname } = useLocation()
  return <output data-testid="where">{pathname}</output>
}

const showMenu = (nav = member) => render(
  <MemoryRouter initialEntries={['/spaces/shop/projects']}><ProjectMenu nav={nav} icons={false} onHide={vi.fn()} /><Where /></MemoryRouter>,
)
const openSwitcher = () => fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
const switcher = () => within(screen.getByRole('dialog', { name: 'Switch space' }))
const rowsOf = (heading: string) => within(switcher().getByRole('region', { name: heading })).getAllByRole('link').map((l) => l.textContent)
const spacePin = (space: string) => ({ id: `pin-${space}`, kind: 'SPACE', itemId: space, name: space, href: `/spaces/${space}`, avatarUrl: null })
const opened = (...ids: string[]) => localStorage.setItem('recentSpaces', JSON.stringify(ids))

beforeEach(() => {
  reads.spaces = { data: spaces }
  reads.pins = { data: [] }
  reads.pressed = []
  reads.refetch.mockReset()
  localStorage.clear()
})
afterEach(cleanup)

describe('a space’s menu (N4, N5) @SC-2299', () => {
  it('heads with the space’s name ▾ and no pin, then the sections the view sends, the one shown marked', () => {
    showMenu()
    const menu = screen.getByRole('navigation', { name: 'Shop menu' })
    expect(within(menu).queryByRole('button', { name: 'Pin' })).toBeNull()
    expect(within(menu).getByRole('button', { name: 'Shop, switch space' }).getAttribute('aria-expanded')).toBe('false')
    const links = within(within(menu).getByRole('list', { name: 'Shop sections' })).getAllByRole('link')
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Overview', '/spaces/shop'], ['Projects', '/spaces/shop/projects'], ['People', '/spaces/shop/people'], ['Settings', '/spaces/shop/settings'],
    ])
    expect(links[1].getAttribute('aria-current')).toBe('page')
  })

  it('at icon width the space’s picture opens the switcher', () => {
    render(<MemoryRouter><ProjectMenu nav={member} icons onHide={vi.fn()} /></MemoryRouter>)
    openSwitcher()
    expect(rowsOf('Pinned')).toEqual(['Your space'])
  })

  it('a landing page’s menu is its Overview alone', () => {
    showMenu(spaceNavOf({ id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', sections: ['overview'] }, 'overview'))
    expect(within(screen.getByRole('list', { name: 'Leadership sections' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Overview'])
  })
})

describe('the switcher (N6, N7, §6) @SC-2301', () => {
  it('lists Pinned (Your space, then the spaces pinned) then Recent, the one shown marked, and All spaces once at the foot', () => {
    reads.pins = { data: [spacePin('fin'), { ...spacePin('p1'), kind: 'PROJECT' }] }
    opened('shop', 'fin', 'lead')
    showMenu()
    openSwitcher()
    expect(rowsOf('Pinned')).toEqual(['Your space', 'Finance'])
    expect(rowsOf('Recent')).toEqual(['Shophere', 'Leadership'])
    expect(switcher().getByRole('link', { name: /Shop/ }).getAttribute('aria-current')).toBe('page')
    expect(switcher().getAllByRole('link', { name: 'All spaces →' })).toHaveLength(1)
    expect(switcher().queryByRole('region', { name: 'Your spaces' })).toBeNull()
    expect(switcher().queryByRole('searchbox')).toBeNull()
  })

  it('a pin icon on each team space’s row, never on Your space’s: Pin on a recent one, Unpin on a pinned one', () => {
    reads.pins = { data: [spacePin('fin')] }
    opened('lead')
    showMenu()
    openSwitcher()
    expect(switcher().getAllByRole('button', { name: /^(Pin|Unpin) / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Unpin Finance', 'Pin Leadership'])
    expect(switcher().queryByRole('button', { name: /Your space/ })).toBeNull()
    // Shown on hover or focus beside the rail.
    expect(switcher().getByRole('button', { name: 'Pin Leadership' }).className).toContain('opacity-0')
  })

  it('pressing the pin pins the space, without opening it or closing the switcher', async () => {
    opened('lead')
    showMenu()
    openSwitcher()
    fireEvent.click(switcher().getByRole('button', { name: 'Pin Leadership' }))
    await waitFor(() => expect(reads.pressed).toEqual([['pinItem', { kind: 'SPACE', itemId: 'lead' }]]))
    expect(screen.getByTestId('where').textContent).toBe('/spaces/shop/projects')
    expect(screen.getByRole('dialog', { name: 'Switch space' })).toBeTruthy()
  })

  it('pressing Unpin unpins it', async () => {
    reads.pins = { data: [spacePin('fin')] }
    showMenu()
    openSwitcher()
    fireEvent.click(switcher().getByRole('button', { name: 'Unpin Finance' }))
    await waitFor(() => expect(reads.pressed).toEqual([['unpinItem', { kind: 'SPACE', itemId: 'fin' }]]))
  })

  it('a new person sees Your space alone: no Recent, and no other space listed', () => {
    showMenu()
    openSwitcher()
    expect(rowsOf('Pinned')).toEqual(['Your space'])
    expect(switcher().queryByRole('region', { name: 'Recent' })).toBeNull()
    expect(switcher().queryByRole('link', { name: 'Leadership' })).toBeNull()
  })

  it('while the pins are unread, Pinned is Your space alone and nothing is said', () => {
    reads.pins = {}
    opened('fin')
    showMenu()
    openSwitcher()
    expect(rowsOf('Pinned')).toEqual(['Your space'])
    expect(rowsOf('Recent')).toEqual(['Finance'])
    expect(switcher().queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('when the pins could not be read, says so under Pinned with Try again, and switching still works (§6)', () => {
    reads.pins = { error: new Error('down') }
    opened('fin')
    showMenu()
    openSwitcher()
    const pinned = within(switcher().getByRole('region', { name: 'Pinned' }))
    expect(pinned.getByText(/Your pins could not be read/)).toBeTruthy()
    expect(pinned.getByRole('button', { name: 'Try again' })).toBeTruthy()
    fireEvent.click(switcher().getByRole('link', { name: 'Finance' }))
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance')
  })

  it('choosing a space opens it and closes the switcher, focus back on the name', () => {
    opened('fin')
    showMenu()
    openSwitcher()
    fireEvent.click(switcher().getByRole('link', { name: 'Finance' }))
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Shop, switch space' }))
  })

  it('Your space opens at `/space`', () => {
    showMenu()
    openSwitcher()
    expect(switcher().getByRole('link', { name: 'Your space' }).getAttribute('href')).toBe('/space')
  })

  it('says “Loading…” in the list while the spaces are read @SC-2321', () => {
    reads.spaces = {}
    showMenu()
    openSwitcher()
    expect(switcher().getByText('Loading…')).toBeTruthy()
    expect(switcher().getByRole('link', { name: 'All spaces →' })).toBeTruthy()
  })

  it('says the spaces could not be read, with Try again, and keeps the list open @SC-2321', () => {
    reads.spaces = { error: new Error('down') }
    showMenu()
    openSwitcher()
    expect(switcher().getByText('Spaces could not be read.')).toBeTruthy()
    fireEvent.click(switcher().getByRole('button', { name: 'Try again' }))
    expect(reads.refetch).toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Switch space' })).toBeTruthy()
  })

  it('from eight spaces a search lists every space the person can see that matches, in one list A–Z', () => {
    reads.spaces = { data: [...spaces, ...['Alpha', 'Bravo', 'Charlie', 'Delta'].map((n) => ({ id: n, key: n, name: n, kind: 'TEAM', myRole: null }))] }
    opened('shop')
    showMenu()
    openSwitcher()
    fireEvent.change(switcher().getByRole('searchbox', { name: 'Find a space' }), { target: { value: 'a' } })
    expect(rowsOf('Spaces')).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Finance', 'Leadership', 'Your space'])
    expect(switcher().queryByRole('region', { name: 'Pinned' })).toBeNull()
    expect(switcher().queryByRole('region', { name: 'Recent' })).toBeNull()
    fireEvent.change(switcher().getByRole('searchbox', { name: 'Find a space' }), { target: { value: 'zz' } })
    expect(switcher().getByText('No space matches.')).toBeTruthy()
  })

  it('closes on Esc with nothing moved', () => {
    showMenu()
    openSwitcher()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('where').textContent).toBe('/spaces/shop/projects')
  })
})

describe('on a phone, the space’s drawer (N24) @SC-2301', () => {
  const showDrawer = (onClose = vi.fn()) => {
    render(<MemoryRouter initialEntries={['/spaces/shop/projects']}><ProjectDrawer nav={member} onClose={onClose} /><Where /></MemoryRouter>)
    return onClose
  }

  it('the name ▾ on top, then its sections; choosing a section closes it', () => {
    const onClose = showDrawer()
    const drawer = within(screen.getByRole('dialog', { name: 'Shop menu' }))
    expect(drawer.getAllByRole('link').map((l) => l.textContent)).toEqual(['Overview', 'Projects', 'People', 'Settings'])
    fireEvent.click(drawer.getByRole('link', { name: 'People' }))
    expect(onClose).toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/spaces/shop/people')
  })

  it('the name brings up the switcher as the second and last layer, with ‹ back; choosing a space closes it', () => {
    opened('lead')
    const onClose = showDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    const layer = within(screen.getByRole('dialog', { name: 'Switch space' }))
    expect(layer.queryByRole('button', { name: /switch space/ })).toBeNull()
    fireEvent.click(layer.getByRole('button', { name: "Back to Shop's menu" }))
    expect(screen.getByRole('dialog', { name: 'Shop menu' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Switch space' })).getByRole('link', { name: 'Leadership' }))
    expect(onClose).toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/spaces/leadership')
  })

  it('the pin icon is always shown on a phone, not only on hover', () => {
    opened('lead')
    showDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    const pin = within(screen.getByRole('dialog', { name: 'Switch space' })).getByRole('button', { name: 'Pin Leadership' })
    expect(pin.className).not.toContain('opacity-0')
  })
})
