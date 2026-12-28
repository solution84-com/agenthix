// @vitest-environment jsdom
/**
 * The keyboard in the phone's one drawer, inside the whole frame (SC-2374): Tab goes round the open drawer and never
 * reaches the dimmed page or the conversation behind it; going back a layer returns to the row or the name that opened
 * it; Try again keeps the keyboard in the drawer; closed, focus is back on what opened it.
 */
import { fireEvent, screen, waitFor, render, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('../../components/slot/__tests__/slotFakes').then((m) => m.operations))
vi.mock('../../../pins/components/PinButton', () => import('../../components/slot/__tests__/slotFakes').then((m) => m.pinButton))
vi.mock('../../components/slot/yourSpaceMenu', () => import('../../components/slot/__tests__/slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../projects/screen/NewProjectDialog', () => import('../../components/slot/__tests__/slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../components/sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => <button type="button">Solution84, organisations</button> }))
vi.mock('../../components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../ShellPanelHost', () => ({ ShellPanelHost: () => null }))
vi.mock('../VoiceBar', () => ({ VoiceBar: () => null }))
vi.mock('../../../dock/DockPhoneButton', () => ({ DockPhoneButton: () => null }))
vi.mock('../../../storage/pages/viewer/FileViewerHost', () => ({ ShellFileViewer: () => null }))

import { ShellFrame } from '../ShellFrame'
import { NavDrawerProvider } from '../../context/NavDrawerContext'
import { failed, server } from '../../components/slot/__tests__/slotFakes'
import { drawer, inDrawer, isOpen, layer, onAPhone, row } from '../../components/sidebar/__tests__/phoneDrawerHarness'
import { pressTab, tabStops } from '../../testing/pressTab'

const frame = () => (
  <MemoryRouter initialEntries={['/']}>
    <NavDrawerProvider>
      <ShellFrame framed breadcrumbs={[{ label: 'Home' }]} dock={<button type="button">In the conversation</button>}>
        <button type="button">On the page</button>
      </ShellFrame>
    </NavDrawerProvider>
  </MemoryRouter>
)

/** Pressed as the keyboard presses it: on the control that has focus. */
const press = (el: HTMLElement) => { el.focus(); fireEvent.click(el) }
const menuButton = () => screen.getByRole('button', { name: 'Open menu' })
const escape = () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

const width = window.innerWidth
beforeEach(onAPhone)
afterEach(() => { window.innerWidth = width })

describe('the keyboard in the open drawer @SC-2374', () => {
  it('Tab goes round the drawer, forwards and back, never to the page or the conversation behind it', () => {
    render(frame())
    press(menuButton())
    const stops = tabStops().length
    expect(stops).toBeGreaterThan(5)
    for (let i = 0; i <= stops; i++) expect(drawer().contains(pressTab())).toBe(true)
    for (let i = 0; i <= stops; i++) expect(drawer().contains(pressTab({ shift: true }))).toBe(true)
  })

  it('closed, focus is back on ☰, and Tab reaches the page and the conversation, not the drawer out of sight', () => {
    render(frame())
    press(menuButton())
    escape()
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(menuButton())
    const round = tabStops().map(() => pressTab()!)
    expect(round).toContain(screen.getByRole('button', { name: 'On the page' }))
    expect(round).toContain(screen.getByRole('button', { name: 'In the conversation' }))
    expect(round.some((el) => drawer().contains(el))).toBe(false)
  })

  it('a window made wide with the drawer open leaves the page usable', () => {
    render(frame())
    press(menuButton())
    window.innerWidth = 1400
    fireEvent(window, new Event('resize'))
    expect(tabStops()).toContain(screen.getByRole('button', { name: 'On the page' }))
  })

  it.each(['‹ back', 'Esc'])('%s from a place’s panel returns to the row that opened it', (way) => {
    render(frame())
    press(menuButton())
    press(row('Boards'))
    expect(layer()).toBe('panel')
    if (way === 'Esc') escape()
    else press(inDrawer().getByRole('button', { name: 'Back to the menu' }))
    expect(layer()).toBe('places')
    expect(document.activeElement).toBe(row('Boards'))
  })

  it('back from a switcher returns to the name that opened it, then to the place’s row', () => {
    render(frame())
    press(menuButton())
    press(row('Spaces'))
    press(inDrawer().getByRole('button', { name: 'Your space, switch space' }))
    expect(layer()).toBe('switcher')
    press(inDrawer().getByRole('button', { name: 'Back' }))
    expect(document.activeElement).toBe(inDrawer().getByRole('button', { name: 'Your space, switch space' }))
    escape()
    expect(document.activeElement).toBe(row('Spaces'))
  })

  it('back from New task in… returns to New task', () => {
    server.data['getPanelList:TASK'] = { pinned: [], recent: [], nextCursor: null, unanswered: [] }
    render(frame())
    press(menuButton())
    press(row('Your tasks'))
    press(inDrawer().getByRole('button', { name: 'New task' }))
    press(inDrawer().getByRole('button', { name: 'Back' }))
    expect(document.activeElement).toBe(inDrawer().getByRole('button', { name: 'New task' }))
  })

  it('Try again in a panel that could not be read keeps the keyboard in the drawer, through Loading… and the answer', async () => {
    delete server.data['getSpace:yours']
    server.errors['getSpace:yours'] = failed
    const view = render(frame())
    press(menuButton())
    press(row('Spaces'))
    press(inDrawer().getByRole('button', { name: 'Try again' }))
    expect(server.refetch).toHaveBeenCalled()
    delete server.errors['getSpace:yours']
    view.rerender(frame())
    expect(inDrawer().getByTestId('panel-loading')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(drawer()))
    server.data['getSpace:yours'] = { id: 's0', key: 'person-u1', name: 'Dana', kind: 'PERSON', sections: ['overview'] }
    view.rerender(frame())
    await waitFor(() => expect(within(drawer()).queryByTestId('panel-loading')).toBeNull())
    expect(drawer().contains(document.activeElement)).toBe(true)
    expect(drawer().contains(pressTab())).toBe(true)
  })
})
