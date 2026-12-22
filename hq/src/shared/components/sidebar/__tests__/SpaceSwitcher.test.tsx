// @vitest-environment jsdom
/**
 * A space's switcher (N6, N7, §6): the name ▾ opens Pinned then Recent, All spaces at the foot, a pin on each team
 * space's row; loading, failed and empty states. The menu it heads, its foot's missing pin row and the switcher on a
 * phone are in SpaceSwitcherMenu.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => import('./spaceSwitcherFakes').then((m) => m.operations))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { reads } from './spaceSwitcherFakes'
import { spaces, showMenu, openSwitcher, switcher, rowsOf, spacePin, opened, resetReads } from './spaceSwitcherHarness'

beforeEach(resetReads)
afterEach(cleanup)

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

  it('while HQ’s record is unread there is no Recent and no Your spaces yet; if it could not be read, it says so there, over Your spaces @SC-1929', () => {
    reads.recent = {}
    showMenu()
    openSwitcher()
    expect(switcher().queryByRole('region', { name: 'Recent' })).toBeNull()
    expect(switcher().queryByRole('region', { name: 'Your spaces' })).toBeNull()
    cleanup()
    reads.recent = { error: new TypeError('Failed to fetch') }
    showMenu()
    openSwitcher()
    const recent = within(switcher().getByRole('region', { name: 'Recent' }))
    expect(recent.getByRole('status').textContent).toBe('Recent could not be read. Try again')
    fireEvent.click(recent.getByRole('button', { name: 'Try again' }))
    expect(reads.refetchRecent).toHaveBeenCalled()
    expect(rowsOf('Your spaces')).toEqual(['Finance', 'Shop'])
  })

  it('when Recent could not be read, a person with a pin still reaches their other spaces @SC-1929', () => {
    reads.pins = { data: [spacePin('fin')] }
    reads.recent = { error: new TypeError('Failed to fetch') }
    showMenu()
    openSwitcher()
    expect(rowsOf('Pinned')).toEqual(['Your space', 'Finance'])
    expect(rowsOf('Your spaces')).toEqual(['Shop'])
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
