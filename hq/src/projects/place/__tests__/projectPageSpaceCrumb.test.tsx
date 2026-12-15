// @vitest-environment jsdom
/**
 * N18 on the project page with no place menu: an org admin's facts start their breadcrumb with the project's space. The
 * page takes it from the facts, never from a list of projects the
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

const h = vi.hoisted(() => ({ spaces: undefined as unknown, error: null as unknown, asked: [] as string[] }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string) => {
    h.asked.push(op)
    return op === 'getProjectSpaces'
      ? { data: h.spaces, error: h.error, isLoading: false, refetch: vi.fn() }
      : { data: undefined, error: null, isLoading: false, refetch: vi.fn() }
  },
  useAction: () => vi.fn(),
  getProjectSpaces: 'getProjectSpaces', takeOverProject: 'takeOverProject',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: { label: string; href?: string }[] }) => (
    <div>
      <nav aria-label="crumbs">{breadcrumbs.map(c => `${c.label}${c.href ? ` <${c.href}>` : ''}`).join(' / ')}</nav>
      {children}
    </div>
  ),
}))

import { ProjectFactsPage } from '../ProjectFactsPage'
import type { ProjectFact } from '../../screen/TakeOver'

const crumbs = () => screen.getByRole('navigation', { name: 'crumbs' }).textContent

afterEach(() => { cleanup(); h.spaces = undefined; h.error = null; h.asked = []; })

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
