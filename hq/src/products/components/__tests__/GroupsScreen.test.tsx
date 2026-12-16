// @vitest-environment jsdom
/** Programs (every screen reviewed spec §3): the list beside the one opened, its projects as cards, File a project for admins. */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const ops = vi.hoisted(() => ({ role: 'ADMIN' as string | undefined }))
const PROGRAMS = [{ id: 'pg1', name: 'Launch in Japan', slug: 'launch-in-japan', description: 'Open the shop in Japan by year end', status: 'active', _count: { projects: 1 } }]
const PROJECTS = [
  { id: 'p1', key: 'WEB', name: 'Website Redesign', description: 'New branding', productId: 'pr1', programId: null, personalOwnerId: null, isMember: true, boards: [{ id: 'b' }], tasks: [{ status: 'DONE' }, { status: 'TODO' }] },
  { id: 'p2', key: 'CHK', name: 'Checkout v2', description: null, productId: 'pr1', programId: 'pg1', personalOwnerId: null, isMember: true, boards: [], tasks: [] },
  { id: 'p3', key: 'DOC', name: 'Docs site', description: null, productId: null, programId: null, personalOwnerId: null, isMember: true },
]
vi.mock('wasp/client/operations', () => ({
  useQuery: (query: string) => ({
    data: query === 'getPrograms' ? PROGRAMS : query === 'getProjects' ? PROJECTS
      : query === 'getProjectCards' ? { cards: [] } : query === 'getUserSettings' ? (ops.role ? { role: ops.role } : undefined) : undefined,
    isLoading: false,
  }),
  useAction: () => vi.fn(),
  getProducts: 'getProducts', getPrograms: 'getPrograms', getProjects: 'getProjects', getProjectCards: 'getProjectCards', getUserSettings: 'getUserSettings',
  deleteProduct: 'dp', deleteProgram: 'dg', createProduct: 'cp', updateProduct: 'up', createProgram: 'cg', updateProgram: 'ug', updateProject: 'upj',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@agenthix/ui/projects', () => ({
  ProjectCard: ({ project, to }: { project: { name: string }; to: string }) => <a href={to} data-testid="project-card">{project.name}</a>,
}))

import { GroupsScreen } from '../GroupsScreen'

const show = (slug?: string) => render(<MemoryRouter><GroupsScreen slug={slug} /></MemoryRouter>)
beforeEach(() => { ops.role = 'ADMIN' })
afterEach(cleanup)

describe('Programs @SC-677', () => {
  it('shows a program’s goal and the projects filed under it', () => {
    show('launch-in-japan')
    expect(screen.getByText('Goal: Open the shop in Japan by year end')).toBeTruthy()
    expect(screen.getAllByTestId('project-card').map(c => c.textContent)).toEqual(['Checkout v2'])
    expect(within(screen.getByRole('heading', { name: 'Launch in Japan' }).parentElement!).getByText('active')).toBeTruthy()
  })

  it('offers an admin New and File a project, and a member neither', () => {
    show('launch-in-japan')
    expect(screen.getByRole('button', { name: 'File a project' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /New/ })).toBeTruthy()
    cleanup()
    ops.role = 'MEMBER'
    show('launch-in-japan')
    expect(screen.queryByRole('button', { name: 'File a project' })).toBeNull()
    expect(screen.queryByRole('button', { name: /New/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  })
})
