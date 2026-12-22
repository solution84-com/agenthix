// @vitest-environment jsdom
/**
 * "Not up to date" is drawn in the page's heading (#229), so what is under the heading is the same with it and without
 * it. The heights themselves are measured in a browser: `e2e/notUpToDate.spec.ts`.
 */
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, stale: false }))
vi.mock('wasp/client/operations', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAction: () => vi.fn(),
  useQuery: (op: string) => ({
    data: h.data[op], isLoading: false, refetch: vi.fn(),
    error: h.stale && h.data[op] !== undefined ? new Error('HQ did not answer.') : null,
    dataUpdatedAt: h.stale ? Date.now() - 5 * 60_000 : Date.now(),
  }),
  getBoardViewsAcrossProjects: 'getBoardViewsAcrossProjects',
  getWorkrooms: 'getWorkrooms',
  getRoutinesAcrossProjects: 'getRoutinesAcrossProjects',
}))
vi.mock('../AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('../phoneActions', () => ({ usePhoneActions: () => false }))
vi.mock('../../components/NoExecutionSiteNotice', () => ({ NoExecutionSiteNotice: () => null, useNoExecutionSite: () => false }))
vi.mock('../../hooks/useMayWork', () => ({ useWhyNotWorkWhere: () => () => undefined }))
vi.mock('../../../projects/workroom/useWorkroomLive', () => ({
  TICK_MS: 30_000, useWorkroomClock: () => ({ now: new Date('2026-11-07T12:00:00Z'), todayFrom: 'x' }), useWorkroomActs: () => ({ act: vi.fn(), busy: false, dialog: null }),
}))

import { BoardsPage } from '../../../projects/pages/BoardsPage'
import { RoutinesPage } from '../../../projects/pages/RoutinesPage'
import { WorkroomsPage } from '../../../projects/workroom/WorkroomsPage'
import { HeadingLine } from '../HeadingLine'

const NO_COUNTS = { needsYou: 0, needsAsking: 0, needsFailed: 0, running: 0, runningTasks: 0, runningReplies: 0, waiting: 0, finishedToday: 0, spentToday: 0, ready: 0, inProjects: 0 }

beforeEach(() => {
  h.stale = false
  h.data = {
    getBoardViewsAcrossProjects: [],
    getRoutinesAcrossProjects: [],
    getWorkrooms: { counts: NO_COUNTS, projects: [], unanswered: [] },
  }
})
afterEach(cleanup)

/** The markup under the heading, less the ids React numbers afresh on each render. */
const under = () => screen.getByRole('main').innerHTML.replace(/(id|for|aria-[a-z]+)="[^"]*"/g, '')

describe.each([['Boards', BoardsPage], ['Workrooms', WorkroomsPage], ['Routines', RoutinesPage]] as const)('%s, while a refresh keeps failing @SC-1930', (title, Page) => {
  const show = () => render(<MemoryRouter><Page /></MemoryRouter>)

  it('says so in the heading, and changes nothing under it', () => {
    show()
    const before = under()
    expect(screen.queryByText(/Not up to date/)).toBeNull()
    cleanup()
    h.stale = true
    show()
    expect(under()).toBe(before)
    const line = screen.getByTestId('heading-line')
    expect(within(line).getByRole('status').textContent).toMatch(/^Not up to date · read \d\d:\d\d · Try again$/)
    expect(within(line).getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: title }).parentElement!.contains(line)).toBe(true)
  })
})

it('a line with no heading to sit in is drawn where it is, not lost', () => {
  render(<HeadingLine><p>Not up to date</p></HeadingLine>)
  expect(screen.getByText('Not up to date')).toBeTruthy()
})
