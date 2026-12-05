// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ q: {} as Record<string, unknown>, refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ refetch: h.refetch, dataUpdatedAt: 0, ...h.q }),
  useAction: () => vi.fn(),
  getOrgAdminProjectFacts: 'getOrgAdminProjectFacts',
  takeOverProject: 'takeOverProject',
}))
vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) => <a href={to} className={className}>{children}</a>,
}))

import { OtherProjects } from '../OtherProjects'
import { ProjectFactCard } from '../TakeOver'

const fact = (id: string, name: string) => ({
  id, key: id.toUpperCase(), name, space: { id: 's1', key: 'finance', name: 'Finance' },
  admins: [{ userId: 'u1', name: 'Sam Ray', handle: 'sam', avatarUrl: null, state: 'active' as const }],
  memberCount: 3, lastActivityAt: new Date().toISOString(),
})

afterEach(() => { cleanup(); h.q = {} })

describe('an org admin\'s other projects (spaces S9b, N21a) @SR13 @SC-2318', () => {
  it('folds the closed ones under Closed', () => {
    h.q = { data: [fact('aud', '2027 audit'), { ...fact('old', '2025 audit'), closedAt: '2026-11-30T10:00:00.000Z' }], isLoading: false }
    render(<OtherProjects shownIds={new Set()} />)
    const fold = screen.getByText('Closed · 1').closest('details')!
    expect(fold.open).toBe(false)
    expect(fold.textContent).toContain('2025 audit')
    expect(fold.textContent).not.toContain('2027 audit')
  })

  it('shows each project they are not in as its facts with the take-over, leaving out those already on the page', () => {
    h.q = { data: [fact('aud', '2027 audit'), fact('web', 'Website')], isLoading: false }
    render(<OtherProjects shownIds={new Set(['web'])} />)
    expect(screen.getByText('Other projects in the organisation · 1')).toBeTruthy()
    const card = screen.getByRole('article', { name: '2027 audit' })
    expect(card.textContent).toContain('Finance · AUD')
    expect(card.textContent).toContain('Admin: Sam Ray')
    expect(card.textContent).toContain('3 members')
    expect(screen.queryByRole('article', { name: 'Website' })).toBeNull()
    expect(screen.getByRole('link', { name: '2027 audit' }).getAttribute('href')).toBe('/projects/AUD')
    fireEvent.click(screen.getByRole('button', { name: 'Take over administration…' }))
    expect(screen.getByText(/You become an admin of 2027 audit\. Its members are told/)).toBeTruthy()
  })

  it('draws nothing when there are none', () => {
    h.q = { data: [], isLoading: false }
    const { container } = render(<OtherProjects shownIds={new Set()} />)
    expect(container.textContent).toBe('')
  })
})

describe('a fact card\'s buttons (N21a, S20)', () => {
  it('sit side by side, wrapping when the card is narrow, never one full-width button above another', () => {
    render(<ProjectFactCard fact={fact('aud', '2027 audit')} onTakeOver={vi.fn()} move={{ label: 'Move…', name: 'Move 2027 audit to another space…', onPress: vi.fn() }} />)
    const actions = screen.getByTestId('fact-card-actions')
    expect(actions.className).toMatch(/\bflex-wrap\b/)
    expect(actions.className).not.toMatch(/\bflex-col\b/)
    const [takeOver, move] = Array.from(actions.querySelectorAll('button'))
    expect(takeOver.textContent).toBe('Take over administration…')
    expect(move.getAttribute('aria-label')).toBe('Move 2027 audit to another space…')
    for (const b of [takeOver, move]) expect(b.className).not.toMatch(/\bw-full\b/)
    expect(move.className).toBe(takeOver.className)
  })

  it('is a compact row below md, as a project card is, and a bordered card from md', () => {
    render(<ProjectFactCard fact={fact('aud', '2027 audit')} onTakeOver={vi.fn()} />)
    const card = screen.getByRole('article', { name: '2027 audit' }).className.split(/\s+/)
    // No card frame on a phone: the frame's classes come only with md.
    for (const frame of ['border', 'p-4', 'bg-surface-1']) {
      expect(card).not.toContain(frame)
      expect(card).toContain(`md:${frame}`)
    }
  })
})
