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
  recent: {} as { data?: unknown; error?: Error | null },
  asked: [] as unknown[],
  refetch: vi.fn(),
  pressed: [] as [string, unknown][],
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getSpaces: 'getSpaces', getProjects: 'getProjects', getPins: 'getPins', getPanelList: 'getPanelList', getProjectSpaces: 'getProjectSpaces',
  pinItem: 'pinItem', unpinItem: 'unpinItem',
  useQuery: (q: string, args?: unknown) => q === 'getSpaces'
    ? { data: reads.spaces.data, error: reads.spaces.error ?? null, refetch: reads.refetch }
    : q === 'getPins'
      ? { data: reads.pins.data, error: reads.pins.error ?? null, dataUpdatedAt: 0, refetch: vi.fn() }
      : q === 'getPanelList'
        ? (reads.asked.push(args), { data: reads.recent.data, error: reads.recent.error ?? null, refetch: vi.fn() })
        : { data: undefined, error: null, refetch: vi.fn() },
  useAction: (a: string) => async (args: unknown) => { reads.pressed.push([a, args]) },
}))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { SpaceSwitcherButton } from '../SpaceSwitcher'
import { PlaceSections } from '../PlacePanel'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { PhoneLayerContext, type PhoneSwitcher } from '../../slot/SlotContext'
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

/** A space's menu as the Spaces panel draws it (its name ▾ and its sections); the panel's own frame is the slot's tests'. */
function SpaceMenu({ nav }: { nav: PlaceNav }) {
  return (
    <nav aria-label={`${nav.name} menu`}>
      <SpaceSwitcherButton currentId={nav.id} label={`${nav.name}, switch space`} className="">{nav.name}</SpaceSwitcherButton>
      <PlaceSections nav={nav} />
    </nav>
  )
}
const showMenu = (nav = member) => render(
  <MemoryRouter initialEntries={['/spaces/shop/projects']}><SpaceMenu nav={nav} /><Where /></MemoryRouter>,
)
const openSwitcher = () => fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
const switcher = () => within(screen.getByRole('dialog', { name: 'Switch space' }))
const rowsOf = (heading: string) => within(switcher().getByRole('region', { name: heading })).getAllByRole('link').map((l) => l.textContent)
const spacePin = (space: string) => ({ id: `pin-${space}`, kind: 'SPACE', itemId: space, name: space, href: `/spaces/${space}`, avatarUrl: null })
/** What HQ answers for the space switcher's Recent: the spaces opened, newest first. */
const opened = (...ids: string[]) => { reads.recent = { data: { pinned: [], recent: ids.map((id) => ({ id })), nextCursor: null, unanswered: [] } } }

beforeEach(() => {
  reads.spaces = { data: spaces }
  reads.pins = { data: [] }
  reads.recent = { data: { pinned: [], recent: [], nextCursor: null, unanswered: [] } }
  reads.asked = []
  reads.pressed = []
  reads.refetch.mockReset()
  localStorage.clear()
})
afterEach(cleanup)

describe('a space’s menu (N4, N5) @SC-2299', () => {
  it('heads with the space’s name ▾, then the sections the view sends, the one shown marked', () => {
    showMenu()
    const menu = screen.getByRole('navigation', { name: 'Shop menu' })
    expect(within(menu).getByRole('button', { name: 'Shop, switch space' }).getAttribute('aria-expanded')).toBe('false')
    const links = within(within(menu).getByRole('list', { name: 'Shop sections' })).getAllByRole('link')
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Overview', '/spaces/shop'], ['Projects', '/spaces/shop/projects'], ['People', '/spaces/shop/people'], ['Settings', '/spaces/shop/settings'],
    ])
    expect(links[1].getAttribute('aria-current')).toBe('page')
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
    expect(rowsOf('Recent')).toEqual(['Shop', 'Leadership'])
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
    // Nothing at rest, pinned or not: shown on hover or focus, in the state pressing it changes.
    for (const name of ['Unpin Finance', 'Pin Leadership']) {
      const pin = switcher().getByRole('button', { name })
      expect(pin.className).toContain('opacity-0')
      expect(pin.className).toContain('group-hover:opacity-100')
      expect(pin.className).toContain('group-focus-within:opacity-100')
    }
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

  it('reads Recent from HQ’s record of the spaces opened, the first three, and never from the browser', () => {
    localStorage.setItem('recentSpaces', JSON.stringify(['lead']))
    opened('fin')
    showMenu()
    openSwitcher()
    expect(reads.asked).toContainEqual({ kind: 'SPACE', limit: 3 })
    expect(rowsOf('Recent')).toEqual(['Finance'])
  })

  it('while HQ’s record is unread there is no Recent and no Your spaces yet; if it could not be read, the list falls back to Your spaces', () => {
    reads.recent = {}
    showMenu()
    openSwitcher()
    expect(switcher().queryByRole('region', { name: 'Recent' })).toBeNull()
    expect(switcher().queryByRole('region', { name: 'Your spaces' })).toBeNull()
    cleanup()
    reads.recent = { error: new Error('down') }
    showMenu()
    openSwitcher()
    expect(switcher().queryByRole('region', { name: 'Recent' })).toBeNull()
    expect(rowsOf('Your spaces')).toEqual(['Finance', 'Shop'])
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

describe('no Pin / Unpin row at the switcher’s foot (owner’s decision, 5 Dec) @SC-2301', () => {
  it('a team space’s switcher has no row pinning the space shown: its page carries that pin', () => {
    showMenu()
    openSwitcher()
    expect(switcher().queryByTestId('pin-current')).toBeNull()
  })
})

describe('on a phone, the switcher replaces the drawer’s second layer (L15, N24) @SC-2301', () => {
  const showInDrawer = () => {
    const shown: { current: PhoneSwitcher | null } = { current: null }
    const close = vi.fn()
    const api = { back: vi.fn(), close, showSwitcher: (sw: PhoneSwitcher) => { shown.current = sw } }
    render(
      <MemoryRouter initialEntries={['/spaces/shop/projects']}>
        <PhoneLayerContext.Provider value={api}><SpaceMenu nav={member} /></PhoneLayerContext.Provider>
        <Where />
      </MemoryRouter>,
    )
    return { shown, close }
  }
  const showList = (sw: PhoneSwitcher) => render(<MemoryRouter initialEntries={['/spaces/shop/projects']}>{sw.list}<Where /></MemoryRouter>)

  it('the name ▾ opens no pop-up: it hands the drawer the switcher, titled Switch space', () => {
    const { shown } = showInDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shown.current?.title).toBe('Switch space')
  })

  it('a phone shows no pin on any row, the row’s room being the name’s; choosing a space closes the drawer', () => {
    opened('lead')
    const { shown, close } = showInDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    cleanup()
    showList(shown.current!)
    expect(screen.queryByRole('button', { name: /^(Pin|Unpin) / })).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Leadership' }))
    expect(close).toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/spaces/leadership')
  })
})
