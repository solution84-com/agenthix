// @vitest-environment jsdom
/**
 * The panel slot's behaviour beside the rail, continued from panelSlot.test.tsx (panel-slot.md §2–§5): a press, the
 * keyboard, a failed panel that stays, beside an expanded dock, and the place the slot follows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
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
import { usePanelSlot, HOVER_CLOSE_MS, HOVER_OPEN_MS } from '../usePanelSlot'
import { failed, resetServer, server, yourView } from './slotFakes'
import { DockContext, type DockValue } from '../../../../dock/DockContext'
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

describe('a press (P10)', () => {
  it('opens the landing page and the panel, which stays until Esc or a click outside', () => {
    floating()
    renderSlot()
    fireEvent.click(rail('Spaces'))
    expect(screen.getByTestId('where').textContent).toBe('/space')
    fireEvent.mouseLeave(rail('Spaces'))
    wait(HOVER_CLOSE_MS * 3)
    expect(panel('floating')).not.toBeNull()
    fireEvent.pointerDown(document.body)
    expect(panels()).toHaveLength(0)

    fireEvent.click(rail('Spaces'))
    fireEvent.keyDown(within(panel('floating')!).getByTestId('keep-open'), { key: 'Escape' })
    expect(panels()).toHaveLength(0)
    expect(document.activeElement).toBe(rail('Spaces'))
  })
  it('a press on Home or Agents closes a floating panel: Home shows none, Agents has none (P1, P10, walk 112)', () => {
    floating()
    renderSlot({ at: '/routines' })
    for (const to of ['Home', 'Agents']) {
      fireEvent.click(rail('Routines'))
      expect(panel('floating')?.getAttribute('data-slot-place')).toBe('routines')
      fireEvent.click(rail(to))
      expect(panels()).toHaveLength(0)
      fireEvent.mouseLeave(rail(to))
      wait(HOVER_CLOSE_MS * 5)
      expect(panels()).toHaveLength(0)
    }
  })

  it('docked on All routines, “Let the panel float”, then Home in the rail: Home shows no panel (P1, P10, walk 112)', () => {
    renderSlot({ at: '/routines' })
    fireEvent.click(within(panel('docked')!).getByTestId('keep-open'))
    expect(panel('floating')?.getAttribute('data-slot-place')).toBe('routines')
    fireEvent.click(rail('Home'))
    expect(screen.getByTestId('where').textContent).toBe('/')
    wait(HOVER_CLOSE_MS * 5)
    expect(panels()).toHaveLength(0)
  })

  it('a panel let float, then a navigation to Home made off the page (Back), leaves Home with no panel (P1, walk 112)', () => {
    floating()
    renderSlot({ at: '/routines' })
    fireEvent.click(rail('Routines'))
    expect(panel('floating')).not.toBeNull()
    fireEvent.click(screen.getByTestId('go-home'))
    expect(screen.getByTestId('where').textContent).toBe('/')
    expect(panels()).toHaveLength(0)
  })

  it('on Home a rest still floats a panel, and a press from Home keeps it on the landing page (P5, P10)', () => {
    floating()
    renderSlot()
    fireEvent.mouseEnter(rail('Routines'))
    wait(HOVER_OPEN_MS)
    expect(panel('floating')).not.toBeNull()
    fireEvent.click(rail('Routines'))
    expect(screen.getByTestId('where').textContent).toBe('/routines')
    expect(panel('floating')?.getAttribute('data-slot-place')).toBe('routines')
  })
})

describe('the keyboard (P11, T4)', () => {
  it('rail → Right arrow → name ▾ → ↓ → Esc returns focus to the rail item; no trap', () => {
    floating()
    renderSlot()
    rail('Spaces').focus()
    fireEvent.keyDown(rail('Spaces'), { key: 'ArrowRight' })
    expect(screen.getByTestId('where').textContent).toBe('/')
    const name = within(panel('floating')!).getByRole('button', { name: 'Your space, switch space' })
    expect(document.activeElement).toBe(name)
    fireEvent.keyDown(name, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(name)
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    // ↓ on the name ▾ opens its switcher; Esc closes only the switcher, back on the name.
    expect(screen.getByRole('dialog', { name: 'Switch space' })).toBeTruthy()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Switch space' })).toBeNull()
    expect(panel('floating')).not.toBeNull()
    expect(document.activeElement).toBe(name)

    // ↓ walks the panel: keep-open, then the menu.
    name.blur()
    within(panel('floating')!).getByTestId('keep-open').focus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toBe('Overview')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(panels()).toHaveLength(0)
    expect(document.activeElement).toBe(rail('Spaces'))
  })

  it('Space opens the panel alone too; Left arrow closes a floating one', () => {
    floating()
    renderSlot()
    fireEvent.keyDown(rail('Spaces'), { key: ' ' })
    expect(panel('floating')).not.toBeNull()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(panels()).toHaveLength(0)
    expect(document.activeElement).toBe(rail('Spaces'))
  })

  it('Esc in a docked panel returns focus to its rail item and leaves the panel', () => {
    renderSlot({ at: '/space/projects' })
    const link = within(panel('docked')!).getByRole('link', { name: 'Overview' })
    link.focus()
    fireEvent.keyDown(link, { key: 'Escape' })
    expect(panel('docked')).not.toBeNull()
    expect(document.activeElement).toBe(rail('Spaces'))
  })

  it('marks the rail as the navigation landmark, each place with a panel saying whether it is open', () => {
    renderSlot({ at: '/projects' })
    expect(rail('Projects').getAttribute('aria-expanded')).toBe('true')
    expect(rail('Spaces').getAttribute('aria-expanded')).toBe('false')
    expect(rail('Home').getAttribute('aria-expanded')).toBeNull()
  })
})

describe('a failed panel stays (P17, T5)', () => {
  it('keeps the panel and Try again after the pointer leaves, until Esc; no ✕', () => {
    floating()
    server.data['getSpace:yours'] = undefined
    server.errors['getSpace:yours'] = failed
    renderSlot()
    fireEvent.mouseEnter(rail('Spaces'))
    wait(HOVER_OPEN_MS)
    const p = panel('floating')!
    expect(within(p).getByText('Your space could not be read')).toBeTruthy()
    expect(within(p).getByText('Something went wrong in HQ.')).toBeTruthy()
    expect(within(p).queryByRole('button', { name: /close/i })).toBeNull()
    fireEvent.mouseLeave(rail('Spaces'))
    wait(HOVER_CLOSE_MS * 5)
    expect(panel('floating')).not.toBeNull()
    fireEvent.click(within(panel('floating')!).getByRole('button', { name: 'Try again' }))
    expect(server.refetch).toHaveBeenCalled()
    fireEvent.keyDown(within(panel('floating')!).getByRole('button', { name: 'Try again' }), { key: 'Escape' })
    expect(panels()).toHaveLength(0)
  })
})

describe('a failed docked panel holds nothing (P7a, P17)', () => {
  it('a rest on another place floats nothing over it; a press swaps it', () => {
    server.data['getSpace:yours'] = undefined
    server.errors['getSpace:yours'] = failed
    renderSlot({ at: '/space/projects' })
    expect(within(panel('docked')!).getByTestId('panel-failed')).toBeTruthy()
    fireEvent.mouseEnter(rail('Projects'))
    wait(HOVER_OPEN_MS)
    expect(panel('floating')).toBeNull()
    fireEvent.click(rail('Projects'))
    expect(panel('docked')?.getAttribute('aria-label')).toBe('Projects menu')
    expect(panel('floating')).toBeNull()
  })
})

describe('beside an expanded dock (P15)', () => {
  it('choosing in a panel first returns the dock to its side', () => {
    const setPosition = vi.fn()
    const dock = { position: 'expanded', setPosition } as unknown as DockValue
    render(
      <MemoryRouter initialEntries={['/space/projects']}>
        <DockContext.Provider value={dock}><AppSidebar placeNav={null} wide /></DockContext.Provider>
      </MemoryRouter>,
    )
    fireEvent.click(within(panel('docked')!).getByRole('link', { name: 'Overview' }))
    expect(setPosition).toHaveBeenCalledWith('docked')
  })
})

describe('the place the slot follows (R2, P3)', () => {
  it('keeps the panel a choice was made in across the navigation it made; any other navigation follows the page', () => {
    const { result, rerender } = renderHook((p: { pathname: string; addressPlace: string | null }) => usePanelSlot({ wide: true, room: true, ...p }), {
      initialProps: { pathname: '/boards', addressPlace: 'boards' as string | null },
    })
    expect(result.current.chosen).toBe('boards')
    act(() => result.current.choose('boards', '/projects/AGX/boards/platform'))
    rerender({ pathname: '/projects/AGX/boards/platform', addressPlace: 'projects' })
    expect(result.current.chosen).toBe('boards')
    rerender({ pathname: '/projects/WEB', addressPlace: 'projects' })
    expect(result.current.chosen).toBe('projects')
    rerender({ pathname: '/', addressPlace: null })
    expect(result.current.chosen).toBe('projects')
  })
})
