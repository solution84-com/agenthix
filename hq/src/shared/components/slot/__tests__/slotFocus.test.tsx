// @vitest-environment jsdom
/**
 * Focus and failure in the slot (panel-slot.md P11, P13, P14, P16, P17): focus that survives a panel's Loading… and its
 * Try again, Your space's panel when the page's read fails, the failure's words, the rail place of a floating panel,
 * and keep-open's reason.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../yourSpaceMenu', () => import('./slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { AppSidebar } from '../../AppSidebar'
import { HOVER_CLOSE_MS, HOVER_OPEN_MS } from '../usePanelSlot'
import { DOCKED_KEY } from '../slotState'
import { KEEP_OPEN, KeepOpenButton, NEEDS_ROOM, NEEDS_WIDER } from '../PanelChrome'
import { SlotPanelContext, type SlotPanelApi } from '../SlotContext'
import { failed, resetServer, server, yourView } from './slotFakes'

const tree = (at: string) => (
  <MemoryRouter initialEntries={[at]}>
    <AppSidebar placeNav={null} wide />
  </MemoryRouter>
)

const rail = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name })
const panels = () => screen.queryAllByTestId('place-menu')
const panel = (mode: 'docked' | 'floating') => panels().find((p) => p.getAttribute('data-mode') === mode) ?? null
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const bodyOf = (p: HTMLElement) => p.querySelector<HTMLElement>('[data-panel-body]')!

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetServer()
  server.data.getProjects = []
  server.data.getPins = []
})
afterEach(() => { vi.useRealTimers() })

describe('focus while a panel reads (P11, T4)', () => {
  it('opened from the keyboard before its read answers, focus waits on the rail item, then lands on the name ▾', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    const { rerender } = render(tree('/'))
    rail('Spaces').focus()
    fireEvent.keyDown(rail('Spaces'), { key: 'ArrowRight' })
    expect(within(panel('floating')!).getByTestId('panel-loading')).toBeTruthy()
    expect(document.activeElement).toBe(rail('Spaces'))
    server.data['getSpace:yours'] = yourView
    rerender(tree('/'))
    expect(document.activeElement).toBe(within(panel('floating')!).getByRole('button', { name: 'Your space, switch space' }))
  })

  it('a panel left before its read answers takes no focus when it opens again by the pointer', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    const { rerender } = render(tree('/'))
    rail('Spaces').focus()
    fireEvent.keyDown(rail('Spaces'), { key: 'ArrowRight' })
    fireEvent.keyDown(rail('Spaces'), { key: 'Escape' })
    expect(panels()).toHaveLength(0)
    rail('Boards').focus()
    server.data['getSpace:yours'] = yourView
    rerender(tree('/'))
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    expect(panel('floating')).not.toBeNull()
    expect(document.activeElement).toBe(rail('Boards'))
  })
})

describe('focus after Try again (P11, P17)', () => {
  function failedAndFocused(at: string, mode: 'docked' | 'floating') {
    server.errors['getSpace:yours'] = failed
    const view = render(tree(at))
    if (mode === 'floating') {
      rail('Spaces').focus()
      fireEvent.keyDown(rail('Spaces'), { key: 'ArrowRight' })
    }
    const again = within(panel(mode)!).getByRole('button', { name: 'Try again' })
    again.focus()
    return view
  }

  it('stays in the panel’s body through Loading… and the answer', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    const { rerender } = failedAndFocused('/', 'floating')
    fireEvent.click(document.activeElement!)
    expect(server.refetch).toHaveBeenCalled()
    delete server.errors['getSpace:yours']
    rerender(tree('/'))
    expect(within(panel('floating')!).getByTestId('panel-loading')).toBeTruthy()
    expect(document.activeElement).toBe(bodyOf(panel('floating')!))
    server.data['getSpace:yours'] = yourView
    rerender(tree('/'))
    expect(document.activeElement).toBe(bodyOf(panel('floating')!))
    // ↓ from the body goes to its first item.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toBe('Overview')
  })

  it('stays in the panel’s body when the read fails again', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    const { rerender } = failedAndFocused('/', 'floating')
    fireEvent.click(document.activeElement!)
    delete server.errors['getSpace:yours']
    rerender(tree('/'))
    server.errors['getSpace:yours'] = failed
    rerender(tree('/'))
    const p = panel('floating')!
    expect(within(p).getByTestId('panel-failed')).toBeTruthy()
    expect(document.activeElement).toBe(bodyOf(p))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toBe('Try again')
  })

  it('docked: Esc from the body after Try again returns focus to the rail item, the panel staying', () => {
    const { rerender } = failedAndFocused('/space/projects', 'docked')
    fireEvent.click(document.activeElement!)
    delete server.errors['getSpace:yours']
    rerender(tree('/space/projects'))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(panel('docked')).not.toBeNull()
    expect(document.activeElement).toBe(rail('Spaces'))
  })
})

describe('Your space’s panel on its own page (P16, P17)', () => {
  it('says Your space could not be read, with Try again, when the page’s read fails; never Loading… for ever', () => {
    server.errors.getMyPersonalProject = failed
    render(tree('/space'))
    const p = panel('docked')!
    expect(within(p).getByText('Your space could not be read')).toBeTruthy()
    fireEvent.click(within(p).getByRole('button', { name: 'Try again' }))
    expect(server.refetch).toHaveBeenCalled()
  })

  it('says so too when the page’s read of the space itself fails', () => {
    server.data.getMyPersonalProject = { key: 'DANA' }
    server.errors['getProjectByKey:DANA'] = failed
    render(tree('/space'))
    expect(within(panel('docked')!).getByText('Your space could not be read')).toBeTruthy()
  })

  it('says Loading… while the page reads', () => {
    render(tree('/space'))
    expect(within(panel('docked')!).getByTestId('panel-loading')).toBeTruthy()
  })
})

describe('the failure names what failed (P17)', () => {
  it('“Your space” when no space was named', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    server.errors['getSpace:yours'] = failed
    render(tree('/'))
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    expect(within(panel('floating')!).getByText('Your space could not be read')).toBeTruthy()
  })

  it('“This space” for a space the address names', () => {
    server.errors['getSpace:shop'] = failed
    render(tree('/spaces/shop'))
    expect(within(panel('docked')!).getByText('This space could not be read')).toBeTruthy()
  })
})

describe('the rail place of a floating panel (L4, P17)', () => {
  it('keeps its look while its failed panel is held open after the pointer leaves, without becoming the lit place', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    server.errors['getSpace:yours'] = failed
    render(tree('/'))
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    fireEvent.mouseLeave(rail('Spaces'))
    wait(HOVER_CLOSE_MS * 3)
    expect(panel('floating')).not.toBeNull()
    expect(rail('Spaces').getAttribute('data-floating')).toBe('true')
    expect(rail('Spaces').className).toContain('bg-surface-hover')
    expect(rail('Spaces').getAttribute('aria-current')).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(rail('Spaces').getAttribute('data-floating')).toBeNull()
  })
})

describe('keep-open’s reason (P13, P14)', () => {
  const api = (unavailable: 'narrow' | 'room'): SlotPanelApi => ({
    place: 'spaces', mode: 'floating', pageNav: null, pathname: '', remembered: null, forget: () => {},
    keepOpen: { pressed: false, available: false, unavailable, toggle: () => {} }, hold: () => {}, showDialog: () => {},
  })

  it('a narrow window and no room beside the dock say different things', () => {
    for (const [why, words] of [['narrow', NEEDS_WIDER], ['room', NEEDS_ROOM]] as const) {
      const { unmount } = render(<SlotPanelContext.Provider value={api(why)}><KeepOpenButton /></SlotPanelContext.Provider>)
      fireEvent.mouseEnter(screen.getByTestId('keep-open'))
      expect(screen.getByTestId('tooltip').textContent).toBe(words)
      // The tooltip is for the eye only: a screen reader hears the reason as the button's description.
      expect(screen.getByRole('button', { name: KEEP_OPEN, description: words })).toBe(screen.getByTestId('keep-open'))
      unmount()
    }
  })

  it('while it can be kept open, the button has no reason to describe', () => {
    render(<SlotPanelContext.Provider value={{ ...api('narrow'), keepOpen: { pressed: false, available: true, toggle: () => {} } }}><KeepOpenButton /></SlotPanelContext.Provider>)
    expect(screen.getByTestId('keep-open').hasAttribute('aria-describedby')).toBe(false)
  })
})
