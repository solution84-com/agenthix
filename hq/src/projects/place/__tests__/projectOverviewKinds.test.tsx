// @vitest-environment jsdom
/** The Overview of Your space and of a personal project: the project Overview for one person's work, with no Lead or People. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))

const h = vi.hoisted(() => ({ total: 0, agents: 1 as number, description: null as string | null, mayPlan: true }))
const wren = { id: 'a1', name: 'Wren', handle: 'wren', role: 'Writer', avatarUrl: null }
vi.mock('wasp/client/operations', async importOriginal => ({
  ...(await importOriginal<object>()),
  useQuery: (op: string) => {
    if (op === 'getProjectPreview') {
      return { data: { project: { id: 'p1', key: 'MINE', name: 'Notes', description: h.description, lead: null, defaultAgentId: null }, people: [], agents: h.agents ? [wren] : [] } }
    }
    if (op === 'getProjectOverview') {
      return { data: { milestones: { ours: [], others: [] }, needs: [], work: { now: { rows: [], more: 0 }, next: { rows: [], more: 0 }, counts: { running: 0, waiting: 0, late: 0, latestBy: 0, dueThisWeek: 0, dueToday: 0 }, sprints: [] }, counts: { BACKLOG: 0, TODO: 0, IN_PROGRESS: 0, DONE: 0, total: h.total }} }
    }
    if (op === 'getProjects') {
      return { data: [{ id: 'p1', key: 'MINE', isMember: true, myRole: 'ADMIN', personalOwnerId: h.mayPlan ? 'me' : null, closedAt: null, name: 'Notes', personalSpace: false }, { id: 'p2', key: 'ZED', name: 'Zed notes', personalOwnerId: 'me', personalSpace: false }, { id: 'p3', key: 'ABE', name: 'Abe notes', personalOwnerId: 'me', personalSpace: false }] }
    }
    return { data: undefined }
  },
  useAction: () => vi.fn(),
  setTaskOnBehalfOf: vi.fn(),
  getProjectPreview: 'getProjectPreview', getProjectOverview: 'getProjectOverview', getProjects: 'getProjects',
  getTaskSession: 'getTaskSession', getSessionPendingManifest: 'getSessionPendingManifest',
  runTask: 'runTask', updateTask: 'updateTask', approveManifest: 'approveManifest', rejectManifest: 'rejectManifest',
}))
vi.mock('../../../people/AuthedPersonAvatar', () => ({ personAvatarOf: () => null }))
vi.mock('../../../people/PersonProfileCard', () => ({ PersonProfileTrigger: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../../../agents/profile/AgentProfileCard', () => ({ AgentProfileTrigger: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../../agents/avatarOf', () => ({ avatarOf: () => null }))
vi.mock('../../../shared/hooks/useMayWork', () => ({ useMayWork: () => true }))
vi.mock('../../../pins/components/PinButton', () => ({ PinButton: ({ says }: { says: { pin: string } }) => <button type="button">{says.pin}</button> }))
vi.mock('../overview/NotAddedLine', () => ({ NotAddedLine: () => null }))

import React from 'react'
import { ProjectOverview } from '../ProjectOverview'
import type { ProjectPlaceKind } from '../placeKind'

let at = ''
function Where() { const l = useLocation(); at = l.pathname + l.search; return null }
const show = (kind: ProjectPlaceKind, admin = true) => render(
  <MemoryRouter initialEntries={['/start']}>
    <Where />
    <Routes><Route path="*" element={<ProjectOverview project={{ id: 'p1', key: 'MINE', name: 'Notes' }} kind={kind} isProjectAdmin={admin} />} /></Routes>
  </MemoryRouter>,
)
const card = (name: string) => screen.queryByRole('region', { name })

beforeEach(() => { h.total = 0; h.agents = 1; h.description = null; h.mayPlan = true; at = '' })
afterEach(cleanup)

describe('the Overview of Your space and of a personal project @SC-2442', () => {
  it('has no Lead and no People, and an Agents card that opens the roster', () => {
    for (const kind of ['space', 'personal'] as const) {
      show(kind)
      expect(card('Lead')).toBeNull()
      expect(card('People')).toBeNull()
      expect(within(card('Agents')!).getByText('Wren')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Open the roster' }))
      expect(at).toBe(`${kind === 'space' ? '/space' : '/projects/MINE'}?tool=agents`)
      cleanup()
    }
  })

  it('names Your space so, with a Personal projects card; a personal project has none', () => {
    show('space')
    expect(screen.getByRole('heading', { level: 1, name: 'Your space' })).toBeTruthy()
    const personal = card('Personal projects')!
    expect(within(personal).getAllByRole('link').map(l => l.textContent)).toEqual(['Abe notes', 'Notes', 'Zed notes'])
    expect(screen.queryByRole('button', { name: 'Pin Notes' })).toBeNull()
    cleanup()
    show('personal')
    expect(screen.getByRole('heading', { level: 1, name: 'Notes' })).toBeTruthy()
    expect(card('Personal projects')).toBeNull()
    expect(screen.getByRole('button', { name: 'Pin Notes' })).toBeTruthy()
  })

  it('offers Add a description, and in a project with no tasks New task, which open Settings and Tasks @SC-1046', () => {
    show('personal')
    fireEvent.click(screen.getByRole('button', { name: '＋ Add a description' }))
    expect(at).toBe('/projects/MINE?tool=settings')
    fireEvent.click(screen.getByRole('button', { name: 'New task' }))
    expect(at).toBe('/projects/MINE?tool=tasks')
  })

  it('offers no New task where tasks exist, no Add a description with one, and no change to who is not its admin @SC-1046', () => {
    h.total = 3
    h.description = 'My own notes'
    show('personal', false)
    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull()
    expect(screen.queryByRole('button', { name: '＋ Add a description' })).toBeNull()
    expect(screen.getByText('My own notes')).toBeTruthy()
  })

  it('has no Up next, no Recently finished and no “Private project” line', () => {
    show('personal')
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('Up next')
    expect(text).not.toContain('Recently finished')
    expect(text).not.toContain('Private project')
  })
})
