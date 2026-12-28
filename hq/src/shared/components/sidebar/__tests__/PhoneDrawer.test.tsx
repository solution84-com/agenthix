// @vitest-environment jsdom
/**
 * The phone's one drawer at 390 px (places.md §5, L14–L17b; panel-slot.md P12): the places as rows, a place's panel as
 * its second layer with ‹ back, a switcher replacing that layer, never a third; no right-hand project drawer. A
 * project's menu, Agents, the list panels and keyboard focus are in PhoneDrawerPlaces.test.tsx.
 */
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('../../slot/__tests__/slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('../../slot/__tests__/slotFakes').then((m) => m.pinButton))
vi.mock('../../slot/yourSpaceMenu', () => import('../../slot/__tests__/slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('../../slot/__tests__/slotFakes').then((m) => m.newProjectDialog))
vi.mock('../OrgSwitcher', () => ({ OrgSwitcher: () => <button type="button">Solution84, organisations</button> }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => <div data-testid="panel-rows" /> }))
vi.mock('../../../../dock/DockPhoneButton', () => ({ DockPhoneButton: () => null }))

import { railPanel } from '../../slot/slotPlaces'
import { MAIN_LINKS } from '../mainNav'
import { failed, notFound, server } from '../../slot/__tests__/slotFakes'
import { show, drawer, inDrawer, openMenu, row, where, isOpen, layer, onAPhone } from './phoneDrawerHarness'

const width = window.innerWidth
beforeEach(onAPhone)
afterEach(() => {
  window.innerWidth = width
  vi.useRealTimers()
})

describe('the first layer: the places (L14, L17a)', () => {
  it('keeps the organisation switcher as its header, and lists the places as 44 px rows, a chevron on each place with a panel', () => {
    show()
    openMenu()
    expect(isOpen()).toBe(true)
    expect(inDrawer().getByRole('button', { name: 'Solution84, organisations' })).toBeTruthy()
    for (const link of MAIN_LINKS) {
      const withPanel = !!railPanel(link.to) || link.to === '/agents'
      const el = withPanel ? row(link.label) : inDrawer().getByRole('link', { name: link.label })
      expect(el.className).toContain('min-h-11')
      expect(!!within(el).queryByTestId('drawer-chevron')).toBe(withPanel)
    }
    expect(inDrawer().getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/')
    expect(inDrawer().getByTestId('sidebar-foot')).toBeTruthy()
  })

  it('has no keep-open and no right-hand drawer, at either layer', () => {
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(screen.queryByTestId('keep-open')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a place without a panel is a link: choosing it closes the drawer', () => {
    show('/projects/AGX')
    openMenu()
    fireEvent.click(inDrawer().getByRole('link', { name: 'Home' }))
    expect(where()).toBe('/')
    expect(isOpen()).toBe(false)
  })
})

describe('the second layer: a place’s panel (L14, L17, L17b)', () => {
  it('opens the place’s panel in the drawer, with ‹ back and ✕, and nothing navigates', () => {
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(layer()).toBe('panel')
    const panel = inDrawer().getByRole('navigation', { name: 'Projects menu' })
    expect(panel.getAttribute('data-mode')).toBe('drawer')
    expect(within(panel).getByRole('link', { name: /Website relaunch/ })).toBeTruthy()
    expect(within(panel).getByRole('link', { name: /All projects/ })).toBeTruthy()
    expect(within(panel).getByRole('button', { name: 'Close the menu' })).toBeTruthy()
    expect(where()).toBe('/')
    fireEvent.click(within(panel).getByRole('button', { name: 'Back to the menu' }))
    expect(layer()).toBe('places')
    expect(isOpen()).toBe(true)
  })

  it('Esc goes back one layer, then closes; ✕ closes from the second layer', () => {
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(layer()).toBe('places')
    expect(isOpen()).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(isOpen()).toBe(false)

    openMenu()
    fireEvent.click(row('Spaces'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Close the menu' }))
    expect(isOpen()).toBe(false)
  })

  it('choosing an item closes the drawer and shows the page', () => {
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    fireEvent.click(inDrawer().getByRole('link', { name: /Website relaunch/ }))
    expect(where()).toBe('/projects/WEB')
    expect(isOpen()).toBe(false)
  })

  it('draws the layer only while the drawer is open, so each open reads afresh and starts on the places (R3)', () => {
    vi.useFakeTimers()
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Close the menu' }))
    expect(inDrawer().getByRole('navigation', { name: 'Projects menu' })).toBeTruthy()
    act(() => { vi.advanceTimersByTime(300) })
    expect(inDrawer().queryByRole('navigation', { name: 'Projects menu' })).toBeNull()
    openMenu()
    expect(layer()).toBe('places')
  })

  it('shows a failed read in the layer, with Try again and ‹ back', () => {
    delete server.data['getPanelList:PROJECT']
    server.errors['getPanelList:PROJECT'] = failed
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(inDrawer().getByTestId('panel-failed')).toBeTruthy()
    expect(inDrawer().getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(inDrawer().getByRole('button', { name: 'Back to the menu' })).toBeTruthy()
  })

  it('shows Loading… while the read is under way', () => {
    delete server.data['getPanelList:PROJECT']
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(inDrawer().getByTestId('panel-loading')).toBeTruthy()
  })
})

describe('a switcher replaces the second layer, never a third (L15)', () => {
  beforeEach(() => { server.data.getPins = [{ id: 'x', kind: 'SPACE', itemId: 's1' }] })

  it('Spaces: the space’s name ▾ shows the switcher in place of the panel; ‹ back returns to the panel', () => {
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    const panel = inDrawer().getByRole('navigation', { name: 'Your space menu' })
    expect(within(panel).getByRole('list', { name: 'Your space sections' })).toBeTruthy()
    expect(within(panel).getByRole('link', { name: /All spaces/ })).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Your space, switch space' }))
    expect(layer()).toBe('switcher')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(inDrawer().queryByRole('navigation', { name: 'Your space menu' })).toBeNull()
    const switcher = inDrawer().getByRole('group', { name: 'Switch space' })
    // A phone's rows have no pin: a place is pinned from its own page there.
    expect(within(switcher).getByRole('link', { name: 'Shop' })).toBeTruthy()
    expect(within(switcher).queryByTestId('pin')).toBeNull()
    fireEvent.click(within(switcher).getByRole('button', { name: 'Back' }))
    expect(layer()).toBe('panel')
    // Esc from the switcher also returns to the panel, one layer at a time.
    fireEvent.click(inDrawer().getByRole('button', { name: 'Your space, switch space' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(layer()).toBe('panel')
  })

  it('choosing a space in the switcher closes the drawer and opens it', () => {
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Your space, switch space' }))
    fireEvent.click(inDrawer().getByRole('link', { name: /Shop/ }))
    expect(where()).toBe('/spaces/shop')
    expect(isOpen()).toBe(false)
  })

  it('a space the server says is not there is never named: Your space instead (R3)', () => {
    localStorage.setItem('lastSpace', JSON.stringify({ id: 's9', href: '/spaces/gone' }))
    server.errors['getSpace:gone'] = notFound
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    expect(inDrawer().getByRole('navigation', { name: 'Your space menu' })).toBeTruthy()
    expect(drawer().textContent).not.toContain('gone')
  })
})
