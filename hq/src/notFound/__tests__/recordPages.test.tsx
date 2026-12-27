// @vitest-environment jsdom
/**
 * A record opened by its address (#220): one that is not there and one the person may not see get the same page, and a
 * read that failed is neither: it says it failed, with Try again.
 */
import type { ComponentType, ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Breadcrumb } from '../../shared/layouts/ScreenBar'

const h = vi.hoisted(() => ({ status: 404, message: '' }))
vi.mock('wasp/client/operations', () => new Proxy({
  useQuery: (op: string, _args: unknown, options?: { enabled?: boolean }) => {
    const rest = { isLoading: false, isSuccess: false, dataUpdatedAt: 0, refetch: vi.fn() }
    if (op === 'getUserSettings') return { ...rest, data: { role: 'ADMIN' }, error: null, isSuccess: true }
    if (options?.enabled === false) return { ...rest, data: undefined, error: null }
    return { ...rest, data: undefined, error: Object.assign(new Error(h.message), { statusCode: h.status }) }
  },
  useAction: () => vi.fn(),
} as Record<string, unknown>, {
  has: (_t, name) => name !== 'then',
  get: (t, name) => (name === 'then' ? undefined : name in t ? t[name as string] : String(name)),
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' }, isLoading: false }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocketListener: vi.fn(), useSocket: () => ({ socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() }, isConnected: true }) }))
vi.mock('../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ breadcrumbs = [], children }: { breadcrumbs?: Breadcrumb[]; children: ReactNode }) => <div><nav aria-label="Breadcrumb">{breadcrumbs.map(b => b.label).join(' › ')}</nav>{children}</div>,
}))

type Case = { kind: string; path: string; at: string; title: string; crumb: string; load: () => Promise<ComponentType> }
const PAGES: Case[] = [
  { kind: 'agent', path: '/agents/:handle', at: '/agents/writer', title: 'There is no agent @writer here', crumb: 'Agents › Not found', load: async () => (await import('../../agents/pages/AgentPlacePage')).AgentPlacePage },
  { kind: 'team', path: '/org/teams/:id', at: '/org/teams/t1', title: 'There is no such team here', crumb: 'Organisation › Teams › Not found', load: async () => (await import('../../org/pages/TeamPage')).TeamPage },
  { kind: 'site', path: '/admin/where-work-runs/:executionSiteId', at: '/admin/where-work-runs/s1', title: 'There is no such site here', crumb: 'Manage organisation › Settings › Where work runs › Not found', load: async () => (await import('../../sites/pages/SitePage')).SitePage },
  { kind: 'files of a project', path: '/files/:ownerType/:ownerId', at: '/files/project/p1', title: 'There is no such project here', crumb: 'Projects › Not found', load: async () => (await import('../../storage/pages/FilesPage')).FilesPage },
  { kind: 'routine', path: '/routines/:routineId', at: '/routines/r1', title: 'There is no such routine here', crumb: 'Routines › Not found', load: async () => (await import('../../automation/pages/RoutinePage')).RoutinePage },
  { kind: 'workflow', path: '/workflows/:workflowId', at: '/workflows/w1', title: 'There is no such workflow here', crumb: 'Projects › Not found', load: async () => (await import('../../workflows/pages/WorkflowAddressPage')).WorkflowAddressPage },
  { kind: 'session', path: '/sessions/:id', at: '/sessions/s1', title: 'There is no such session here', crumb: 'Runs › Not found', load: async () => (await import('../../sessions/pages/ChatSessionPage')).ChatSessionPage },
  { kind: 'skill proposal', path: '/library/proposals/:proposalId', at: '/library/proposals/p1', title: 'There is no such proposal here', crumb: 'Library › Waiting for review › Not found', load: async () => (await import('../../assets/pages/review/ProposalReviewPage')).ProposalReviewPage },
]

const open = async ({ load, path, at }: Case, status: number, message: string) => {
  h.status = status
  h.message = message
  const Page = await load()
  render(<MemoryRouter initialEntries={[at]}><Routes><Route path={path} element={<Page />} /></Routes></MemoryRouter>)
  return document.body.textContent
}

beforeEach(() => { h.status = 404; h.message = '' })
afterEach(cleanup)

describe.each(PAGES)('opened by its address: $kind @SC-1937', (page) => {
  // A page's code takes seconds to load on a busy machine, which is not the test's time.
  beforeAll(async () => { await page.load() }, 60_000)

  it('says the same when it is not there and when the person may not see it', async () => {
    const missing = await open(page, 404, 'It was not found.')
    expect(screen.getByRole('heading', { name: page.title })).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toBe(page.crumb)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    cleanup()
    expect(await open(page, 403, 'You are not a member of Payroll.')).toBe(missing)
  })

  it('says a read that failed did fail, with Try again', async () => {
    await open(page, 500, 'broken')
    expect(screen.queryByTestId('not-found')).toBeNull()
    expect(screen.getByText(/could not be read/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
