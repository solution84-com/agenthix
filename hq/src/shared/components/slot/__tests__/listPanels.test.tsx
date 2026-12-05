// @vitest-environment jsdom
/**
 * The places' list panels in the slot (places.md §4, L10–L13b; panel-slot.md P3, P11, P16, P17, P20, T10, T11): one
 * shape for Boards, Your tasks, Your artefacts, Workspaces, Routines and Workrooms; Find, Pinned and Recent by date;
 * more as the person scrolls; the order held while open; loading, empty and failed.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { AppSidebar } from '../../AppSidebar'
import { failed, operations, resetServer, server } from './slotFakes'
import { FIND_REST_MS } from '../useListPanel'

/** The browser's IntersectionObserver, which jsdom lacks: `scrollToEnd` brings every watched end of a list into view. */
const watched = new Set<(entries: { isIntersecting: boolean }[]) => void>()
class FakeObserver {
  constructor(private cb: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() { watched.add(this.cb) }
  disconnect() { watched.delete(this.cb) }
}
const scrollToEnd = async () => { await act(async () => { for (const cb of [...watched]) cb([{ isIntersecting: true }]) }) }
const settle = () => act(async () => { await Promise.resolve() })

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname}{search}</output>
}
const ui = (at: string) => <MemoryRouter initialEntries={[at]}><AppSidebar placeNav={null} wide /><Where /></MemoryRouter>
const renderAt = (at: string) => render(ui(at))

const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')!
const inPanel = () => within(docked())
const foot = () => within(inPanel().getByTestId('panel-foot'))
const headings = () => inPanel().queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const rowNames = (group: string) => within(inPanel().getByRole('region', { name: group })).getAllByRole('link').map((a) => a.title)

const TODAY = new Date().toISOString()
const LONG_AGO = '2020-01-01T12:00:00.000Z'
const item = (id: string, name: string, openedAt: string | null = TODAY, projectName = 'Agenthix product', projectKey = 'AGX') =>
  ({ id, name, href: `/projects/${projectKey}?tool=boards&board=${id}`, projectKey, projectName, openedAt })
const page = (recent: ReturnType<typeof item>[], pinned: ReturnType<typeof item>[] = [], nextCursor: string | null = null) =>
  ({ pinned, recent, nextCursor, unanswered: [] })
const nothing = page([])

beforeEach(() => {
  resetServer()
  watched.clear()
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  server.data.getPins = []
  server.data.getProjects = []
  server.data.getProjectSpaces = []
  server.data.getMyPersonalProject = { id: 'p0', key: 'ME' }
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('one shape (places.md §4, L11) @SC-2382', () => {
  it('Boards: its name and keep-open; Find; Pinned, then Recent under its dates; New board and All boards', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website', LONG_AGO)], [item('b9', 'Month-end close', null)])
    renderAt('/boards')
    expect(docked().getAttribute('aria-label')).toBe('Boards menu')
    expect(inPanel().getByTestId('place-menu-header').textContent).toContain('Boards')
    expect(inPanel().getByTestId('keep-open')).toBeTruthy()
    expect(inPanel().getByRole('searchbox', { name: 'Find a board' })).toBeTruthy()
    expect(headings()).toEqual(['Pinned', 'Today', 'Earlier'])
    expect(rowNames('Pinned')).toEqual(['Month-end close'])
    expect(rowNames('Today')).toEqual(['Platform'])
    expect(foot().getByRole('link', { name: 'New board' }).getAttribute('href')).toBe('/boards?new=board')
    expect(foot().getByRole('link', { name: 'All boards →' }).getAttribute('href')).toBe('/boards')
  })

  it('one kind of heading for every date, each sticking at the top, with no line between groups', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website', LONG_AGO)], [item('b9', 'Close', null)])
    renderAt('/boards')
    const classes = inPanel().getAllByRole('heading', { level: 3 }).filter((h) => h.textContent !== 'Pinned').map((h) => h.className)
    expect(classes).toHaveLength(2)
    expect(new Set(classes).size).toBe(1)
    expect(classes[0]).toContain('sticky')
    expect(classes[0]).toContain('uppercase')
    expect(classes[0]).toContain('text-text-muted')
    expect(docked().querySelector('[data-panel-body] hr, [data-panel-body] [class*="border-t"]')).toBeNull()
  })

  it('a row is named by its item, the page open now highlighted (its second line: listPanelRows.test.tsx)', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Platform', TODAY, 'Cloud launch', 'CLD')])
    renderAt('/boards')
    fireEvent.click(within(inPanel().getByRole('region', { name: 'Today' })).getAllByRole('link')[1])
    const [a, b] = within(inPanel().getByRole('region', { name: 'Today' })).getAllByRole('link', { name: 'Platform' })
    expect(a.getAttribute('aria-current')).toBeNull()
    expect(b.getAttribute('aria-current')).toBe('page')
  })

  it('Recent never shows a pinned one', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b9', 'Close')], [item('b9', 'Close', null)])
    renderAt('/boards')
    expect(rowNames('Today')).toEqual(['Platform'])
  })
})

describe('choosing a row (P3, P20) @SC-2377', () => {
  it('a board opens at its project’s Boards tool, keeping the Boards panel docked and the row marked', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')])
    renderAt('/boards')
    fireEvent.click(inPanel().getByRole('link', { name: 'Platform' }))
    expect(screen.getByTestId('where').textContent).toBe('/projects/AGX?tool=boards&board=b1')
    expect(docked().getAttribute('aria-label')).toBe('Boards menu')
    expect(inPanel().getByRole('link', { name: 'Platform' }).getAttribute('aria-current')).toBe('page')
    const main = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(main.getByRole('link', { name: 'Boards' }).getAttribute('aria-current')).toBe('page')
  })

  it('each row carries its pin, of the place’s kind, laid over its right edge', () => {
    server.data['getPanelList:TASK'] = page([{ ...item('t1', 'Reconcile'), href: '/tasks/AGX-1' }], [{ ...item('t2', 'Cost'), href: '/tasks/AGX-2' }])
    renderAt('/tasks')
    const pins = inPanel().getAllByTestId('pin')
    expect(pins.map((p) => [p.getAttribute('data-kind'), p.getAttribute('data-id'), p.getAttribute('aria-label')]))
      .toEqual([['TASK', 't2', 'Pin Cost'], ['TASK', 't1', 'Pin Reconcile']])
  })
})

describe("Your space's Workroom has no pin (owner's walk, 5 Dec)", () => {
  it('its row carries none, as no pin sits on Your space itself; a team project\'s Workroom row does', () => {
    server.data['getPanelList:WORKROOM'] = page([
      { ...item('me', 'Your space', TODAY, 'Your space', 'ME'), href: '/space?tool=runs' },
      { ...item('p2', 'Shop', TODAY, 'Shop', 'SHOP'), href: '/projects/SHOP?tool=workroom' },
    ])
    renderAt('/workrooms')
    expect(inPanel().getAllByTestId('pin').map((p) => p.getAttribute('data-id'))).toEqual(['p2'])
    expect(rowNames('Today')).toEqual(['Your space', 'Shop'])
  })
})

describe('Recent reads on as the person scrolls (L13, T11) @SC-2378', () => {
  it('reads the next page at the end of the list, and none past the last', async () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')], [], 'c1')
    server.data['getPanelList:BOARD:c1'] = page([item('b2', 'Website', LONG_AGO)], [], null)
    renderAt('/boards')
    expect(inPanel().getByTestId('list-more')).toBeTruthy()
    await scrollToEnd()
    expect(operations.getPanelList).toHaveBeenCalledWith({ kind: 'BOARD', cursor: 'c1' })
    expect(rowNames('Earlier')).toEqual(['Website'])
    expect(inPanel().queryByTestId('list-more')).toBeNull()
  })

  it('a page that failed says so in one line, with Try again, and the rows above stay', async () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')], [], 'c1')
    server.errors['getPanelList:BOARD:c1'] = failed
    renderAt('/boards')
    await scrollToEnd()
    expect(inPanel().getByText('Your boards could not be read.')).toBeTruthy()
    expect(rowNames('Today')).toEqual(['Platform'])
    delete server.errors['getPanelList:BOARD:c1']
    server.data['getPanelList:BOARD:c1'] = page([item('b2', 'Website', LONG_AGO)])
    fireEvent.click(inPanel().getByRole('button', { name: 'Try again' }))
    await settle()
    expect(rowNames('Earlier')).toEqual(['Website'])
  })
})

describe('the order held while the panel is open (L13, T11) @SC-2379 @SC-2380', () => {
  // Whether focus is the keyboard's (`:focus-visible`), which jsdom does not tell as a browser does.
  const focusVisible = (keyboard: boolean) => {
    const matches = Element.prototype.matches
    return vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' ? keyboard : matches.call(this, selector)
    })
  }
  // Roadmap opened again (now first), Website lost.
  const reordered = () => page([item('b3', 'Roadmap', new Date(Date.now() + 1000).toISOString()), item('b1', 'Platform')])

  it('while the pointer is over it, a fresh answer keeps the rows where they were drawn; a row lost is gone at once', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website'), item('b3', 'Roadmap')])
    const view = renderAt('/boards')
    expect(rowNames('Today')).toEqual(['Platform', 'Website', 'Roadmap'])
    fireEvent.pointerEnter(docked())
    server.data['getPanelList:BOARD'] = reordered()
    view.rerender(ui('/boards'))
    expect(rowNames('Today')).toEqual(['Platform', 'Roadmap'])
  })

  it('once the pointer leaves, it takes the latest order and reads the list again', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website'), item('b3', 'Roadmap')])
    const view = renderAt('/boards')
    fireEvent.pointerEnter(docked())
    server.data['getPanelList:BOARD'] = reordered()
    view.rerender(ui('/boards'))
    server.refetch.mockClear()
    fireEvent.pointerLeave(docked())
    expect(rowNames('Today')).toEqual(['Roadmap', 'Platform'])
    expect(server.refetch).toHaveBeenCalled()
  })

  it('with the keyboard’s focus inside it, the order holds; focus moved to the page lets it go', () => {
    const spy = focusVisible(true)
    onTestFinished(() => { spy.mockRestore() })
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website'), item('b3', 'Roadmap')])
    const view = renderAt('/boards')
    const row = inPanel().getByRole('link', { name: 'Platform' })
    act(() => { row.focus() })
    server.data['getPanelList:BOARD'] = reordered()
    view.rerender(ui('/boards'))
    expect(rowNames('Today')).toEqual(['Platform', 'Roadmap'])
    const outside = screen.getByTestId('where')
    outside.tabIndex = -1
    act(() => { outside.focus() })
    expect(rowNames('Today')).toEqual(['Roadmap', 'Platform'])
  })

  it('focus a click left on a row does not hold it: the pointer leaving lets go', () => {
    const spy = focusVisible(false)
    onTestFinished(() => { spy.mockRestore() })
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website'), item('b3', 'Roadmap')])
    const view = renderAt('/boards')
    fireEvent.pointerEnter(docked())
    act(() => { inPanel().getByRole('link', { name: 'Platform' }).focus() })
    server.data['getPanelList:BOARD'] = reordered()
    view.rerender(ui('/boards'))
    expect(rowNames('Today')).toEqual(['Platform', 'Roadmap'])
    fireEvent.pointerLeave(docked())
    expect(rowNames('Today')).toEqual(['Roadmap', 'Platform'])
  })

  it('away from it, an answer that lands is drawn in its own order', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website'), item('b3', 'Roadmap')])
    const view = renderAt('/boards')
    server.data['getPanelList:BOARD'] = reordered()
    view.rerender(ui('/boards'))
    expect(rowNames('Today')).toEqual(['Roadmap', 'Platform'])
  })

  it('takes its order from its own read, never from an answer cached before it was drawn', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website')])
    server.fetchedAfterMount = false
    const view = renderAt('/boards')
    expect(rowNames('Today')).toEqual(['Platform', 'Website'])
    fireEvent.pointerEnter(docked())
    server.fetchedAfterMount = true
    server.data['getPanelList:BOARD'] = page([item('b2', 'Website'), item('b1', 'Platform')])
    view.rerender(ui('/boards'))
    expect(rowNames('Today')).toEqual(['Website', 'Platform'])
  })

  it('a refreshed answer reads the later pages again, so a row lost there is gone too (R3)', async () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')], [], 'c1')
    server.data['getPanelList:BOARD:c1'] = page([item('b2', 'Website', LONG_AGO), item('b3', 'Old', LONG_AGO)])
    const view = renderAt('/boards')
    fireEvent.pointerEnter(docked())
    await scrollToEnd()
    expect(rowNames('Earlier')).toEqual(['Website', 'Old'])
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')], [], 'c1')
    server.data['getPanelList:BOARD:c1'] = page([item('b3', 'Old', LONG_AGO)])
    view.rerender(ui('/boards'))
    await settle()
    expect(rowNames('Earlier')).toEqual(['Old'])
  })
})

describe('Find (§4 item 2) @SC-2376', () => {
  it('searches HQ once typing rests; its results replace the list; nothing found says so', async () => {
    vi.useFakeTimers()
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')])
    server.data['findInPlace:BOARD:web'] = { items: [item('b2', 'Website', null)], nextCursor: null, unanswered: [] }
    server.data['findInPlace:BOARD:zzz'] = { items: [], nextCursor: null, unanswered: [] }
    renderAt('/boards')
    fireEvent.change(inPanel().getByRole('searchbox', { name: 'Find a board' }), { target: { value: 'web' } })
    expect(rowNames('Today')).toEqual(['Platform'])
    act(() => { vi.advanceTimersByTime(FIND_REST_MS) })
    expect(inPanel().queryByRole('region', { name: 'Today' })).toBeNull()
    expect(rowNames('Found')).toEqual(['Website'])
    fireEvent.change(inPanel().getByRole('searchbox', { name: 'Find a board' }), { target: { value: 'zzz' } })
    act(() => { vi.advanceTimersByTime(FIND_REST_MS) })
    expect(inPanel().getByTestId('panel-no-match').textContent).toBe('No board matches.')
    fireEvent.change(inPanel().getByRole('searchbox', { name: 'Find a board' }), { target: { value: '' } })
    expect(rowNames('Today')).toEqual(['Platform'])
  })

  it('a Find that failed says so with Try again', () => {
    vi.useFakeTimers()
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')])
    server.errors['findInPlace:BOARD:web'] = failed
    renderAt('/boards')
    fireEvent.change(inPanel().getByRole('searchbox', { name: 'Find a board' }), { target: { value: 'web' } })
    act(() => { vi.advanceTimersByTime(FIND_REST_MS) })
    expect(inPanel().getByTestId('panel-failed').textContent).toContain('Your boards could not be read')
    fireEvent.click(inPanel().getByRole('button', { name: 'Try again' }))
    expect(server.refetch).toHaveBeenCalled()
  })
})

describe('states (P16, P17, T10) @SC-2347 @SC-2348 @SC-2382', () => {
  const places: [string, string, string, string, string, string | null, string][] = [
    ['/boards', 'BOARD', 'Boards', 'Find a board', 'Boards you pin or open show here.', 'New board', 'All boards →'],
    ['/tasks', 'TASK', 'Your tasks', 'Find a task', 'Tasks you pin or open show here.', 'New task', 'Your tasks →'],
    ['/artefacts', 'ARTEFACT', 'Your artefacts', 'Find an artefact', 'Artefacts you pin or open show here.', null, 'Your artefacts →'],
    ['/workspaces', 'WORKSPACE', 'Workspaces', 'Find a workspace', 'Workspaces you pin or open show here.', null, 'All workspaces →'],
    ['/routines', 'ROUTINE', 'Routines', 'Find a routine', 'Routines you pin or open show here.', 'New routine', 'All routines →'],
    ['/workrooms', 'WORKROOM', 'Workrooms', 'Find a workroom', 'Workrooms you pin or open show here.', null, 'All workrooms →'],
  ]

  it.each(places)('%s with nothing: Find, its one line, its foot', (at, kind, title, find, words, action, all) => {
    server.data[`getPanelList:${kind}`] = nothing
    renderAt(at)
    expect(docked().getAttribute('aria-label')).toBe(`${title} menu`)
    expect(inPanel().getByRole('searchbox', { name: find })).toBeTruthy()
    expect(inPanel().getByTestId('panel-empty').textContent).toBe(words)
    expect(headings()).toEqual([])
    if (action) expect(foot().getByText(action)).toBeTruthy()
    else expect(foot().getAllByRole('link')).toHaveLength(1)
    expect(foot().getByRole('link', { name: all })).toBeTruthy()
  })

  it.each(places)('%s while read: Loading…', (at, _kind, title) => {
    renderAt(at)
    expect(docked().getAttribute('aria-label')).toBe(`${title} menu`)
    expect(inPanel().getByTestId('panel-loading').textContent).toBe('Loading…')
  })

  it.each(places)('%s failed: the read-failure words, Try again, and its foot (P17)', (at, kind, title, _f, _w, _a, all) => {
    server.errors[`getPanelList:${kind}`] = failed
    renderAt(at)
    const what = title === 'Boards' ? 'Your boards' : title.startsWith('Your') ? title : `Your ${title.toLowerCase()}`
    expect(inPanel().getByTestId('panel-failed').textContent).toContain(`${what} could not be read`)
    fireEvent.click(inPanel().getByRole('button', { name: 'Try again' }))
    expect(server.refetch).toHaveBeenCalled()
    expect(foot().getByRole('link', { name: all })).toBeTruthy()
  })

  it('keeps the last answer while a refresh fails (P4b)', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')])
    server.errors['getPanelList:BOARD'] = failed
    renderAt('/boards')
    expect(inPanel().queryByTestId('panel-failed')).toBeNull()
    expect(rowNames('Today')).toEqual(['Platform'])
  })

  it('Workspaces with a site that did not answer names it, never the empty words', () => {
    server.data['getPanelList:WORKSPACE'] = { ...nothing, unanswered: [{ siteId: 's1', label: 'Studio', reason: 'offline', detail: 'The site is offline.' }] }
    renderAt('/workspaces')
    expect(inPanel().queryByTestId('panel-empty')).toBeNull()
    expect(docked().textContent).toContain('Studio')
  })
})

describe('Your tasks’ own section (§4 item 3) @SC-2382', () => {
  it('its filters fixed above the list, with their counts over the page’s tasks; Done has none; one line under them', () => {
    server.data['getPanelList:TASK'] = nothing
    server.data.getMyTaskList = { counts: { all: 3, backlog: 0, todo: 2, inProgress: 1, done: 4, late: 0, noAgent: 0 } }
    renderAt('/tasks?view=todo')
    const filters = within(inPanel().getByRole('list', { name: 'Your tasks filters' }))
    expect(filters.getAllByRole('link').map((a) => a.textContent)).toEqual(['All3', 'Backlog', 'To do2', 'In progress1', 'Done', 'Late'])
    expect(filters.getByRole('link', { name: /To do/ }).getAttribute('aria-current')).toBe('page')
    expect(filters.getByRole('link', { name: /All/ }).getAttribute('aria-current')).toBeNull()
    expect(inPanel().getByTestId('panel-section').className).toContain('border-b')
    expect(inPanel().getByTestId('panel-empty').textContent).toBe('Tasks you pin or open show here.')
  })

  it('the filters are there before their counts are read', () => {
    server.data['getPanelList:TASK'] = nothing
    renderAt('/tasks')
    expect(within(inPanel().getByRole('list', { name: 'Your tasks filters' })).getAllByRole('link')).toHaveLength(6)
  })
})

describe('the keyboard (P11)', () => {
  it('↓ walks keep-open, Find, the rows and their pins, then the foot', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform')], [item('b9', 'Close', null)])
    renderAt('/boards')
    inPanel().getByTestId('keep-open').focus()
    const seen: string[] = []
    for (let i = 0; i < 7; i++) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
      const el = document.activeElement as HTMLElement
      seen.push(el.getAttribute('aria-label') ?? (el.title || el.textContent) ?? '')
    }
    expect(seen).toEqual(['', 'Close', 'Pin Close', 'Platform', 'Pin Platform', 'New board', 'All boards →'])
  })
})
