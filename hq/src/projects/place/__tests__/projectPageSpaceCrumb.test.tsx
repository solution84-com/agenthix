// @vitest-environment jsdom
/**
 * N18 on the two project pages with no place menu: a non-member's preview and an org admin's facts start their
 * breadcrumb with the project's space. The facts page takes it from the facts, never from a list of projects the
 * org admin can see (which does not hold a project they are not in).
 */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ spaces: undefined as unknown, error: null as unknown, asked: [] as string[], recorded: [] as unknown[] }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string) => {
    h.asked.push(op)
    return op === 'getProjectSpaces'
      ? { data: h.spaces, error: h.error, isLoading: false, refetch: vi.fn() }
      : { data: undefined, error: null, isLoading: false, refetch: vi.fn() }
  },
  useAction: () => vi.fn(),
  recordOpen: (args: unknown) => h.recorded.push(args),
  getProjectSpaces: 'getProjectSpaces', joinProject: 'joinProject', takeOverProject: 'takeOverProject',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: { label: string; href?: string }[] }) => (
    <div>
      <nav aria-label="crumbs">{breadcrumbs.map(c => `${c.label}${c.href ? ` <${c.href}>` : ''}`).join(' / ')}</nav>
      {children}
    </div>
  ),
}))
vi.mock('@agenthix/ui/people', () => ({ ProjectOverviewView: () => null }))
// The closed line has tests of its own; this one is about the crumb.
vi.mock('../../screen/ClosingProject', () => ({ ClosedBanner: () => null }))
vi.mock('../../../people/AuthedPersonAvatar', () => ({ personAvatarOf: () => null }))
vi.mock('../../../people/PersonProfileCard', () => ({ PersonProfileTrigger: () => null }))
vi.mock('../../../agents/profile/AgentProfileCard', () => ({ AgentProfileTrigger: () => null }))
vi.mock('../../agents/avatarOf', () => ({ avatarOf: () => null }))

import { ProjectPreviewPage } from '../ProjectPreviewPage'
import { ProjectFactsPage } from '../ProjectFactsPage'
import type { ProjectFact } from '../../screen/TakeOver'

const crumbs = () => screen.getByRole('navigation', { name: 'crumbs' }).textContent
const preview = (id: string) => ({ project: { id, key: 'COST', name: 'Launch costing' } }) as unknown as Parameters<typeof ProjectPreviewPage>[0]['preview']
const FINANCE = { id: 's-fin', key: 'finance', name: 'Finance', kind: 'TEAM' as const }

afterEach(() => { cleanup(); h.spaces = undefined; h.error = null; h.asked = []; h.recorded = [] })

describe("a non-member's preview of a project (N18) @SC-2302", () => {
  it("starts with the project's space, which opens the space", () => {
    h.spaces = [{ ...FINANCE, projectIds: ['p-cost'] }]
    render(<MemoryRouter><ProjectPreviewPage preview={preview('p-cost')} /></MemoryRouter>)
    expect(crumbs()).toBe('Finance </spaces/finance> / Launch costing')
  })

  it('keeps Projects while the spaces are read, or when the read failed', () => {
    render(<MemoryRouter><ProjectPreviewPage preview={preview('p-cost')} /></MemoryRouter>)
    expect(crumbs()).toBe('Projects </projects> / Launch costing')
    cleanup()
    h.error = new Error('network')
    render(<MemoryRouter><ProjectPreviewPage preview={preview('p-cost')} /></MemoryRouter>)
    expect(crumbs()).toBe('Projects </projects> / Launch costing')
  })
})

describe("a non-member's preview records the open (L13)", () => {
  it('once per showing, silently: the PROJECT open, so an open project looked at shows in Recent', () => {
    const { rerender } = render(<MemoryRouter><ProjectPreviewPage preview={preview('p-cost')} /></MemoryRouter>)
    rerender(<MemoryRouter><ProjectPreviewPage preview={preview('p-cost')} /></MemoryRouter>)
    expect(h.recorded).toEqual([{ kind: 'PROJECT', itemId: 'p-cost' }])
  })
})

describe("an org admin's facts of a project they are not in (N18, N21a) @SC-2302", () => {
  const fact: ProjectFact = {
    id: 'p-audit', key: 'AUDIT', name: '2027 audit', space: { id: 's-fin', key: 'finance', name: 'Finance' },
    admins: [], memberCount: 2, lastActivityAt: new Date().toISOString(), closedAt: null,
  }

  it("starts with the facts' own space, and never asks which space the projects it can see are in", () => {
    render(<MemoryRouter><ProjectFactsPage fact={fact} /></MemoryRouter>)
    expect(crumbs()).toBe('Finance </spaces/finance> / 2027 audit')
    expect(h.asked).not.toContain('getProjectSpaces')
  })

  it('says it is closed, and when, in the words its members read; Take over stays, as S18 allows (S9b; design review 2, S3)', () => {
    const closedAt = new Date('2026-12-04T10:00:00Z')
    render(<MemoryRouter><ProjectFactsPage fact={{ ...fact, closedAt: closedAt.toISOString() }} /></MemoryRouter>)
    const lines = screen.getByTestId('fact-lines')
    const day = closedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    expect(lines.textContent).toContain(`Closed${day}`)
    expect(screen.getByRole('button', { name: 'Take over administration…' })).toBeTruthy()
    cleanup()
    render(<MemoryRouter><ProjectFactsPage fact={fact} /></MemoryRouter>)
    expect(screen.getByTestId('fact-lines').textContent).not.toContain('Closed')
  })

  it('a closed one’s card says so too', async () => {
    const { ProjectFactCard } = await import('../../screen/TakeOver')
    const closedAt = new Date('2026-12-04T10:00:00Z')
    render(<MemoryRouter><ProjectFactCard fact={{ ...fact, closedAt }} onTakeOver={vi.fn()} /></MemoryRouter>)
    const day = closedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    expect(screen.getByText(`Closed ${day}`)).toBeTruthy()
  })
})
