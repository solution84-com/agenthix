// @vitest-environment jsdom
/** Home's cards when their reads fail: what is held stays and says how old it is, and a pinned project's missing line is said. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

type Read = { data?: unknown; error?: unknown; dataUpdatedAt?: number }
const h = vi.hoisted(() => ({ reads: {} as Record<string, Read>, tried: [] as string[] }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('wasp/client/operations', () => ({
  getNotifications: 'getNotifications', getMyRuns: 'getMyRuns', getPins: 'getPins', getProjectCards: 'getProjectCards', getProjects: 'getProjects',
  useQuery: (q: string) => ({ data: undefined, error: null, dataUpdatedAt: Date.now(), refetch: () => h.tried.push(q), ...h.reads[q] }),
}))

import { HomeNeedsYou, HomeRunning } from '../components/HomeWaiting'
import { HomePinned } from '../components/HomePinned'

const down = new TypeError('Failed to fetch')
const old = () => Date.now() - 300_000
const pin = { id: 'x', kind: 'PROJECT', itemId: 'p1', name: 'Website', href: '/projects/WEB' }
const project = { id: 'p1', isMember: true, myRole: 'MEMBER' }
const card = { projectId: 'p1', needsYouCount: 0, runningCount: 2 }
const show = (what: React.ReactNode) => render(<MemoryRouter>{what}</MemoryRouter>)

beforeEach(() => { h.reads = {}; h.tried = [] })
afterEach(cleanup)

describe('Home’s cards that hold an old answer @SC-1930', () => {
  it.each([
    ['getNotifications', <HomeNeedsYou />, 'Nothing needs you.'],
    ['getMyRuns', <HomeRunning />, 'Nothing is running.'],
  ] as const)('%s: keeps what it shows and says how old it is, with Try again', (q, shown, content) => {
    h.reads[q] = { data: [], error: down, dataUpdatedAt: old() }
    show(shown)
    expect(screen.getByText(content)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.tried).toEqual([q])
    cleanup()
    h.reads[q] = { data: [], error: down }
    show(shown)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it.each(['getPins', 'getProjectCards', 'getProjects'])('Pinned projects, for %s', (q) => {
    h.reads = { getPins: { data: [pin] }, getProjectCards: { data: { cards: [card] } }, getProjects: { data: [project] } }
    h.reads[q] = { ...h.reads[q], error: down, dataUpdatedAt: old() }
    show(<HomePinned />)
    expect(screen.getByText('2 running')).toBeTruthy()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
  })
})

describe('Home’s pinned projects without what is going on in them @SC-1929', () => {
  it.each(['getProjectCards', 'getProjects'])('says it, with Try again, and keeps the projects: %s', (q) => {
    h.reads = { getPins: { data: [pin] }, getProjectCards: { data: { cards: [card] } }, getProjects: { data: [project] }, [q]: { error: down } }
    show(<HomePinned />)
    expect(screen.getByRole('link', { name: /Website/ })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('What is going on in them could not be read. Try again')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.tried).toEqual([q])
  })
})
