// @vitest-environment jsdom
/**
 * The panel slot's behaviour beside the rail (panel-slot.md §2–§5): hover intent, keep-open and its storage, press,
 * keyboard, widths, and a failed panel that stays.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../yourSpaceMenu', () => import('./slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { AppSidebar } from '../../AppSidebar'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { usePanelSlot, HOVER_CLOSE_MS, HOVER_OPEN_MS } from '../usePanelSlot'
import { DOCKED_KEY, OLD_HIDDEN_KEY } from '../slotState'
import { failed, resetServer, server, yourView } from './slotFakes'
import { DockContext, type DockValue } from '../../../../dock/DockContext'

function Where() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // A navigation made with no press on the page, as the browser's Back is.
  return <><output data-testid="where">{pathname}</output><button type="button" data-testid="go-home" onClick={() => navigate('/')} /></>
}

function renderSlot({ at = '/', nav = null, wide = true }: { at?: string; nav?: PlaceNav | null; wide?: boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <AppSidebar placeNav={nav} wide={wide} />
      <Where />
    </MemoryRouter>,
  )
}

const rail = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name })
const panels = () => screen.queryAllByTestId('place-menu')
const panel = (mode: 'docked' | 'floating') => panels().find((p) => p.getAttribute('data-mode') === mode) ?? null
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const floating = () => localStorage.setItem(DOCKED_KEY, '0')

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
    act(() => { rail('Chat').focus() })
    expect(screen.getByTestId('tooltip').textContent).toBe('Chat')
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
  it('a press on Home, Chat or Agents closes a floating panel: Home and Chat show none, Agents has none (P1, P10, walk 112)', () => {
    floating()
    renderSlot({ at: '/routines' })
    for (const to of ['Home', 'Chat', 'Agents']) {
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
    expect(rail('Chat').getAttribute('aria-expanded')).toBeNull()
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
    expect(within(p).getByText('HQ did not answer.')).toBeTruthy()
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
