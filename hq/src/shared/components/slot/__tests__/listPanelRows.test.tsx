// @vitest-environment jsdom
/**
 * How a list panel draws its groups and rows (places.md L11): Pinned on a quiet raised block with a pin in its
 * heading, the dates plain below with space above each; a row's name with a quiet second line saying where the item
 * lives, and Projects' and Workrooms' rows one line with the project's mark.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { GROUP_HEADING_WORDS, placeAvatarColor } from '@agenthix/ui/primitives'
import { YOUR_SPACE_MARK } from '../../sidebar/spaceNav'
import { AppSidebar } from '../../AppSidebar'
import { ListGroup } from '../ListPanelRows'
import { resetServer, server } from './slotFakes'
import { FIND_REST_MS } from '../useListPanel'

const renderAt = (at: string) => render(<MemoryRouter initialEntries={[at]}><AppSidebar placeNav={null} wide /></MemoryRouter>)
const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')!
const inPanel = () => within(docked())
const group = (name: string) => inPanel().getByRole('region', { name })
const classes = (el: Element) => el.className.split(/\s+/)

const TODAY = new Date().toISOString()
const LONG_AGO = '2020-01-01T12:00:00.000Z'
type Item = { id: string; name: string; href: string; projectKey: string | null; projectName: string | null; openedAt: string | null; livesIn?: string }
const item = (id: string, name: string, openedAt: string | null = TODAY, projectName: string | null = 'Agenthix product', projectKey: string | null = 'AGX'): Item =>
  ({ id, name, href: `/projects/${projectKey ?? 'X'}?tool=boards&board=${id}`, projectKey, projectName, openedAt })
const page = (recent: Item[], pinned: Item[] = []) => ({ pinned, recent, nextCursor: null, unanswered: [] })

beforeEach(() => {
  resetServer()
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  server.data.getPins = []
  server.data.getProjects = []
  server.data.getProjectSpaces = []
  server.data.getMyPersonalProject = { id: 'p0', key: 'ME' }
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('Pinned on a quiet raised block (L11) @SC-2382', () => {
  it('sits on the screen\'s tone one step up, rounded, with a small pin in its heading; the dates stay plain', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website', LONG_AGO)], [item('b9', 'Close', null)])
    renderAt('/boards')
    const pinned = group('Pinned')
    expect(classes(pinned)).toEqual(expect.arrayContaining(['bg-surface-1', 'rounded-lg']))
    const heading = within(pinned).getByRole('heading', { level: 3 })
    expect(heading.textContent).toBe('Pinned')
    expect(heading.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    // Its heading sticks on the block's own fill, so it reads as part of it.
    expect(classes(heading)).toEqual(expect.arrayContaining(['sticky', 'bg-surface-1']))
    for (const date of ['Today', 'Earlier']) {
      expect(classes(group(date))).not.toContain('bg-surface-1')
      expect(within(group(date)).getByRole('heading').querySelector('svg')).toBeNull()
    }
  })

  it('every heading is the design system\'s group heading, sticky at the top', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website', LONG_AGO)], [item('b9', 'Close', null)])
    renderAt('/boards')
    for (const h of inPanel().getAllByRole('heading', { level: 3 })) {
      expect(classes(h)).toEqual(expect.arrayContaining([...GROUP_HEADING_WORDS.split(' '), 'sticky']))
    }
  })

  it('each date group after the first has space above it', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Platform'), item('b2', 'Website', LONG_AGO)])
    renderAt('/boards')
    expect(classes(group('Today'))).toContain('first-of-type:mt-0')
    expect(classes(group('Earlier'))).toContain('mt-2')
  })
})

describe('a row says where its item lives (L11) @SC-2382', () => {
  const where = (link: HTMLElement) => document.getElementById(link.getAttribute('aria-describedby') ?? '')?.textContent ?? null

  it('a board: its name, and its project on a quiet second line that describes the link; no tooltip of the two', () => {
    server.data['getPanelList:BOARD'] = page([item('b1', 'Task state'), item('b2', 'Task state', TODAY, 'Cloud launch', 'CLD')])
    renderAt('/boards')
    const [a, b] = within(group('Today')).getAllByRole('link', { name: 'Task state' })
    expect([where(a), where(b)]).toEqual(['Agenthix product', 'Cloud launch'])
    const line = document.getElementById(a.getAttribute('aria-describedby')!)!
    expect(a.contains(line)).toBe(true)
    expect(classes(line)).toEqual(expect.arrayContaining(['truncate', 'text-micro', 'text-text-muted']))
    expect(a.title).toBe('Task state')
  })

  it.each([
    ['TASK', '/tasks'], ['ROUTINE', '/routines'], ['WORKSPACE', '/workspaces'], ['ARTEFACT', '/artefacts'],
  ])('%s rows carry the line too', (kind, at) => {
    server.data[`getPanelList:${kind}`] = page([item('x1', 'Weekly check')])
    renderAt(at)
    expect(where(within(group('Today')).getByRole('link', { name: 'Weekly check' }))).toBe('Agenthix product')
  })

  it('an item in no project says where it lives instead: Chat, or the conversation it came from', () => {
    server.data['getPanelList:WORKSPACE'] = page([{ ...item('w1', 'Scratch', TODAY, null, null), livesIn: 'Chat' }])
    const view = renderAt('/workspaces')
    expect(where(within(group('Today')).getByRole('link', { name: 'Scratch' }))).toBe('Chat')
    view.unmount()
    server.data['getPanelList:ARTEFACT'] = page([{ ...item('a1', 'Plan', TODAY, null, null), livesIn: 'Q4 numbers' }])
    renderAt('/artefacts')
    expect(where(within(group('Today')).getByRole('link', { name: 'Plan' }))).toBe('Q4 numbers')
  })

  it('Find\'s results carry the line as the list does', () => {
    vi.useFakeTimers()
    server.data['getPanelList:BOARD'] = page([])
    server.data['findInPlace:BOARD:Task'] = { items: [item('b1', 'Task state')], nextCursor: null, unanswered: [] }
    renderAt('/boards')
    fireEvent.change(inPanel().getByRole('searchbox', { name: 'Find a board' }), { target: { value: 'Task' } })
    act(() => { vi.advanceTimersByTime(FIND_REST_MS) })
    expect(where(within(group('Found')).getByRole('link', { name: 'Task state' }))).toBe('Agenthix product')
  })

  it.each([['PROJECT', '/projects'], ['WORKROOM', '/workrooms']])('%s rows are the project itself: one line, with its mark', (kind, at) => {
    server.data[`getPanelList:${kind}`] = page([{ ...item('p1', 'Shop', TODAY, 'Shop', 'SHOP'), href: '/projects/SHOP?tool=workroom' }])
    renderAt(at)
    const link = within(group('Today')).getByRole('link', { name: 'Shop' })
    expect(link.getAttribute('aria-describedby')).toBeNull()
    expect(link.textContent).toBe('S' + 'Shop')
  })

  it('Your space\'s Workroom row reads Your space, with Your space\'s mark, not the stored name\'s', () => {
    server.data['getPanelList:WORKROOM'] = page([{ ...item('p0', 'Your space', TODAY, 'Your space', 'PERS'), href: '/space?tool=runs' }])
    renderAt('/workrooms')
    const link = within(group('Today')).getByRole('link', { name: 'Your space' })
    expect(link.textContent).toBe('Y' + 'Your space')
    const expected = document.createElement('span')
    expected.style.backgroundColor = placeAvatarColor(YOUR_SPACE_MARK)
    expect(link.querySelector('span')!.style.backgroundColor).toBe(expected.style.backgroundColor)
  })
})

describe('rows to tap on a phone (L11, L14)', () => {
  const inDrawer = (kind: 'BOARD' | 'WORKROOM', it: Item) => render(
    <MemoryRouter><ListGroup heading="Today" label="Today" items={[it]} look={{ kind, pinnable: () => false, phone: true }} /></MemoryRouter>,
  )

  it('a one-line row is padded to 44 px or more; a two-line row is tall enough already', () => {
    inDrawer('WORKROOM', item('p1', 'Shop', TODAY, 'Shop', 'SHOP'))
    expect(classes(screen.getByRole('link', { name: 'Shop' }))).toContain('py-2.5')
    inDrawer('BOARD', item('b1', 'Task state'))
    const twoLine = screen.getByRole('link', { name: 'Task state' })
    expect(classes(twoLine)).toContain('py-1.5')
    expect(classes(twoLine)).not.toContain('py-2.5')
  })
})
