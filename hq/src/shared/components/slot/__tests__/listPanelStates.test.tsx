// @vitest-environment jsdom
/**
 * The places' list panels in the slot, continued from listPanels.test.tsx (places.md §4; panel-slot.md P11, P16, P17,
 * T10): Find; loading, empty and failed; Your tasks' own section; and the keyboard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, within } from '@testing-library/react'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))
import { failed, resetServer, server } from './slotFakes'
import { FIND_REST_MS } from '../useListPanel'
import { watched, FakeObserver, renderAt, docked, inPanel, foot, headings, rowNames, item, page, nothing } from './listPanelsHarness'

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
