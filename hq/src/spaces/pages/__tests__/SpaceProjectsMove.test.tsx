// @vitest-environment jsdom
/** Move from a space's Projects list (spaces.md S20, SR7): an org admin's act, from every standing they may hold. */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { SpaceViewOf } from '../../spaceView'
import { memberView, orgAdminView, personView } from './spaceFixtures'

const h = vi.hoisted(() => ({ space: undefined as unknown, role: 'MEMBER' }))

vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({
    data: q === 'getSpace' ? h.space : q === 'getUserSettings' ? { role: h.role } : undefined,
    error: null, isLoading: false, dataUpdatedAt: Date.now(), refetch: vi.fn(),
  }),
  useAction: () => vi.fn(),
  getSpace: 'getSpace', getUserSettings: 'getUserSettings', getProjects: 'getProjects', getProjectCards: 'getProjectCards',
  takeOverProject: 'takeOverProject', joinProject: 'joinProject', getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('../../../projects/screen/NewProjectDialog', () => ({ NewProjectDialog: () => null }))
vi.mock('../../../projects/screen/MoveProjectDialog', () => ({
  MoveProjectDialog: ({ open, project, fromSpaceId }: { open: boolean; project: { id: string; name: string }; fromSpaceId: string }) =>
    (open ? <div data-testid="move-dialog">{`${project.id} from ${fromSpaceId}`}</div> : null),
}))
vi.mock('../../../projects/screen/TakeOver', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTakeOver: () => ({ ask: vi.fn(), dialogs: null }),
}))

import { SpaceProjectsPage, YourSpaceProjectsPage } from '../SpaceProjectsPage'

function show(path: string, view: SpaceViewOf, role: 'ADMIN' | 'MEMBER') {
  h.space = view
  h.role = role
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/spaces/:spaceKey/projects" element={<SpaceProjectsPage />} />
        <Route path="/space/projects" element={<YourSpaceProjectsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}
// A card draws its buttons twice, on the card and on the phone's row, one of them hidden by width.
const moves = () => [...new Set(screen.queryAllByRole('button', { name: /to another space…$/ }).map(b => b.getAttribute('aria-label')))]

beforeEach(() => { h.space = undefined; h.role = 'MEMBER' })
afterEach(cleanup)

describe('Move on a space’s Projects list (S20) @SC-2317', () => {
  it('is not offered to a space member or a space admin who is not an org admin', () => {
    show('/spaces/finance/projects', memberView('MEMBER'), 'MEMBER')
    expect(moves()).toEqual([])
    cleanup()
    show('/spaces/finance/projects', memberView('ADMIN'), 'MEMBER')
    expect(moves()).toEqual([])
  })

  it('is offered to an org admin outside the space, on what they see and on the projects they are not in', () => {
    show('/spaces/finance/projects', orgAdminView(), 'ADMIN')
    expect(moves()).toEqual(['Move Launch costing to another space…', 'Move Board pay review to another space…'])
    fireEvent.click(screen.getByRole('button', { name: 'Move Board pay review to another space…' }))
    expect(screen.getByTestId('move-dialog').textContent).toBe('p-secret from s-fin')
  })

  it('draws Move inside every card, at the size of the card’s other buttons', () => {
    show('/spaces/finance/projects', orgAdminView(), 'ADMIN')
    const seen = screen.getByTestId('space-project')
    expect(within(seen).getAllByRole('button', { name: 'Move Launch costing to another space…' }).length).toBeGreaterThan(0)
    const fact = screen.getByRole('article', { name: 'Board pay review' })
    const [takeOver, move] = within(within(fact).getByTestId('fact-card-actions')).getAllByRole('button')
    expect(takeOver.textContent).toBe('Take over administration…')
    expect(move.getAttribute('aria-label')).toBe('Move Board pay review to another space…')
    expect(move.className).toBe(takeOver.className)
    // A phone's 44 px: the md button's own rule (DESIGN-SYSTEM.md, Sizes).
    expect(move.className).toMatch(/max-sm:min-h-11/)
  })

  it('is offered to an org admin who is also a member of the space, closed projects included', () => {
    show('/spaces/finance/projects', memberView('MEMBER'), 'ADMIN')
    expect(moves()).toEqual([
      'Move Finance operations to another space…', 'Move 2027 audit to another space…',
      'Move Launch costing to another space…', 'Move Old budget to another space…',
    ])
    fireEvent.click(screen.getAllByRole('button', { name: 'Move Finance operations to another space…' })[0])
    expect(screen.getByTestId('move-dialog').textContent).toMatch(/ from s-fin$/)
  })

  it('is never offered in Your space: personal projects never move (S24)', () => {
    show('/space/projects', personView(), 'ADMIN')
    expect(moves()).toEqual([])
  })
})
