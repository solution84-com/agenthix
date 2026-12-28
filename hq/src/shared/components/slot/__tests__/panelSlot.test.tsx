// @vitest-environment jsdom
/**
 * The panel slot's behaviour beside the rail (panel-slot.md §2–§5): the rail at rest, hover intent, keep-open and its
 * storage, Esc, and widths. A press, the keyboard, a failed panel, the dock and the place the slot follows are in
 * panelSlotPress.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'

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

import { HOVER_CLOSE_MS, HOVER_OPEN_MS } from '../usePanelSlot'
import { DOCKED_KEY, OLD_HIDDEN_KEY } from '../slotState'
import { resetServer, server, yourView } from './slotFakes'
import { renderSlot, rail, panels, panel, wait, floating } from './panelSlotHarness'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetServer()
  server.data['getSpace:yours'] = yourView
  server.data.getProjects = []
  server.data.getPins = []
})
afterEach(() => { vi.useRealTimers() })

describe('the rail at rest', () => {
  it('a fresh browser, docked, shows no panel on Home; a rest on a place shows its name and floats nothing (P1, P8, T3a)', () => {
    renderSlot()
    expect(panels()).toHaveLength(0)
    fireEvent.mouseEnter(rail('Spaces'))
    expect(screen.getByTestId('tooltip').textContent).toBe('Spaces')
    wait(HOVER_OPEN_MS * 4)
    expect(panels()).toHaveLength(0)
  })

  it('docked on Home, → on a rail place goes to it, its panel docked, focus staying on the item (P1, P11)', () => {
    renderSlot()
    rail('Boards').focus()
    fireEvent.keyDown(rail('Boards'), { key: 'ArrowRight' })
    expect(screen.getByTestId('where').textContent).toBe('/boards')
    expect(panel('docked')?.getAttribute('aria-label')).toBe('Boards menu')
    expect(panel('floating')).toBeNull()
    expect(document.activeElement).toBe(rail('Boards'))
  })

  it('floating on Home, keep-open in a rested panel goes to its landing page with the panel docked (P1, P6)', () => {
    floating()
    renderSlot()
    fireEvent.mouseEnter(rail('Boards'))
    wait(HOVER_OPEN_MS)
    fireEvent.click(within(panel('floating')!).getByTestId('keep-open'))
    expect(screen.getByTestId('where').textContent).toBe('/boards')
    expect(panel('docked')?.getAttribute('aria-label')).toBe('Boards menu')
    expect(panel('floating')).toBeNull()
    expect(localStorage.getItem(DOCKED_KEY)).toBe('1')
  })
})

describe('hover intent (P5, T3)', () => {
  it('crossing the rail opens nothing; resting opens; leaving both closes after 300 ms', () => {
    floating()
    renderSlot()
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS - 50)
    fireEvent.mouseLeave(rail('Spaces'))
    fireEvent.mouseEnter(rail('Projects'))
    wait(HOVER_OPEN_MS - 50)
    fireEvent.mouseLeave(rail('Projects'))
    wait(HOVER_CLOSE_MS)
    expect(panels()).toHaveLength(0)

    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    expect(panel('floating')?.getAttribute('aria-label')).toBe('Your space menu')
    expect(rail('Spaces').getAttribute('aria-expanded')).toBe('true')

    // Into the panel with no gap: it stays.
    fireEvent.mouseLeave(rail('Spaces'))
    wait(HOVER_CLOSE_MS - 100)
    fireEvent.mouseEnter(panel('floating')!)
    wait(HOVER_CLOSE_MS * 2)
    expect(panel('floating')).not.toBeNull()

    fireEvent.mouseLeave(panel('floating')!)
    wait(HOVER_CLOSE_MS - 1)
    expect(panel('floating')).not.toBeNull()
    wait(1)
    expect(panels()).toHaveLength(0)
    expect(rail('Spaces').getAttribute('aria-expanded')).toBe('false')
  })

  it('floating: a place with a panel shows no tooltip, before or after its panel opens; Home’s at once (P9, T3a)', () => {
    floating()
    renderSlot()
    fireEvent.mouseEnter(rail('Home'))
    expect(screen.getByTestId('tooltip').textContent).toBe('Home')
    expect(rail('Home').getAttribute('aria-expanded')).toBeNull()
    fireEvent.mouseLeave(rail('Home'))
    fireEvent.mouseEnter(rail('Spaces'))
    expect(screen.queryByTestId('tooltip')).toBeNull()
    wait(HOVER_OPEN_MS)
    expect(panel('floating')?.getAttribute('aria-label')).toBe('Your space menu')
    expect(screen.queryByTestId('tooltip')).toBeNull()
    fireEvent.mouseLeave(rail('Spaces'))
    wait(HOVER_CLOSE_MS)
    // Nor on keyboard focus; the accessible name stays.
    act(() => { rail('Projects').focus() })
    expect(screen.queryByTestId('tooltip')).toBeNull()
    expect(rail('Projects').getAttribute('aria-label')).toBe('Projects')
    act(() => { rail('Home').focus() })
    expect(screen.getByTestId('tooltip').textContent).toBe('Home')
  })

  it('below 1280 px the slot floats whatever the kept choice: no tooltip on a place with a panel (P9, P13)', () => {
    renderSlot({ at: '/projects', wide: false })
    fireEvent.mouseEnter(rail('Spaces'))
    expect(screen.queryByTestId('tooltip')).toBeNull()
  })

  it('floats over the page: no dimming layer, raised and shadowed, against the rail', () => {
    floating()
    renderSlot()
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    const p = panel('floating')!
    expect(p.className).toContain('absolute')
    expect(p.className).toContain('left-14')
    expect(p.className).toContain('shadow-pop')
    expect(p.className).toContain('w-56')
    expect(document.querySelector('.bg-scrim')).toBeNull()
  })
})

describe('keep-open (P6, P7, T7)', () => {
  it('a fresh browser starts docked; the control lets it float and keeps it open again, kept in the browser', () => {
    renderSlot({ at: '/space/projects' })
    const docked = panel('docked')!
    expect(docked.className).not.toContain('shadow-pop')
    const keep = within(docked).getByTestId('keep-open')
    expect(keep.getAttribute('aria-pressed')).toBe('true')
    expect(keep.getAttribute('aria-label')).toBe('Let the panel float')

    fireEvent.click(keep)
    expect(localStorage.getItem(DOCKED_KEY)).toBe('0')
    expect(panel('docked')).toBeNull()
    const nowFloating = panel('floating')!
    expect(within(nowFloating).getByTestId('keep-open').getAttribute('aria-label')).toBe('Keep the panel open')
    expect(within(nowFloating).getByTestId('keep-open').getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(within(nowFloating).getByTestId('keep-open'))
    expect(localStorage.getItem(DOCKED_KEY)).toBe('1')
    expect(panel('docked')).not.toBeNull()
  })

  it('a browser that had today’s menu hidden starts floating, and a reload keeps it', () => {
    localStorage.setItem(OLD_HIDDEN_KEY, '1')
    const { unmount } = renderSlot()
    expect(panels()).toHaveLength(0)
    unmount()
    renderSlot()
    expect(panels()).toHaveLength(0)
    expect(localStorage.getItem(OLD_HIDDEN_KEY)).toBeNull()
  })

  it('docked: resting on another place shows only its name and floats nothing; leaving keeps the docked one (P8, P9, T3a)', () => {
    renderSlot({ at: '/projects' })
    expect(panel('docked')?.getAttribute('aria-label')).toBe('Projects menu')
    fireEvent.mouseEnter(rail('Spaces'))
    expect(screen.getByTestId('tooltip').textContent).toBe('Spaces')
    wait(HOVER_OPEN_MS * 4)
    expect(panel('floating')).toBeNull()
    expect(screen.getByTestId('tooltip').textContent).toBe('Spaces')
    expect(rail('Spaces').getAttribute('aria-expanded')).toBe('false')
    fireEvent.mouseLeave(rail('Spaces'))
    wait(HOVER_CLOSE_MS)
    expect(panels()).toHaveLength(1)
    expect(panel('docked')?.getAttribute('aria-label')).toBe('Projects menu')
  })

  it('docked: focusing another rail place shows its name and floats nothing; → swaps the docked panel (P8, P11, T3a)', () => {
    renderSlot({ at: '/projects' })
    act(() => { rail('Spaces').focus() })
    expect(screen.getByTestId('tooltip').textContent).toBe('Spaces')
    wait(HOVER_OPEN_MS * 4)
    expect(panel('floating')).toBeNull()
    fireEvent.keyDown(rail('Spaces'), { key: 'ArrowRight' })
    expect(screen.getByTestId('where').textContent).toBe('/projects')
    expect(panel('floating')).toBeNull()
    expect(panels()).toHaveLength(1)
    const docked = panel('docked')!
    expect(docked.getAttribute('aria-label')).toBe('Your space menu')
    expect(document.activeElement).toBe(within(docked).getByRole('button', { name: 'Your space, switch space' }))
  })

  it('docked: pressing another rail place replaces the docked panel, still docked (P7a)', () => {
    renderSlot({ at: '/projects' })
    fireEvent.click(rail('Spaces'))
    expect(panel('docked')?.getAttribute('data-slot-place')).toBe('spaces')
    expect(panel('floating')).toBeNull()
  })
})

describe('Esc wherever focus is (P10, P7a)', () => {
  it('closes a floating panel after a mouse press, and after keep-open let it float, focus going back to the rail', () => {
    renderSlot({ at: '/space/projects' })
    const keep = within(panel('docked')!).getByTestId('keep-open')
    fireEvent.click(keep)
    // The same panel, let float: the control pressed is still the one in the document.
    expect(within(panel('floating')!).getByTestId('keep-open')).toBe(keep)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(panels()).toHaveLength(0)
    expect(document.activeElement).toBe(rail('Spaces'))

    fireEvent.click(rail('Spaces'))
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(panels()).toHaveLength(0)
  })

  it('leaves a docked panel where it is', () => {
    renderSlot({ at: '/space/projects' })
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(panel('docked')).not.toBeNull()
  })
})

describe('widths (P13)', () => {
  it('below 1280 px panels only float, and keep-open is unavailable with its reason', () => {
    renderSlot({ wide: false })
    expect(panels()).toHaveLength(0)
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    const keep = within(panel('floating')!).getByTestId('keep-open')
    expect(keep.getAttribute('aria-disabled')).toBe('true')
    expect(keep.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(keep)
    expect(panel('docked')).toBeNull()
    fireEvent.mouseEnter(keep)
    expect(screen.getByTestId('tooltip').textContent).toBe('Needs a wider window to keep the panel open')
    // The docked choice is kept, and returns with the room.
    expect(localStorage.getItem(DOCKED_KEY)).toBe('1')
  })
})
