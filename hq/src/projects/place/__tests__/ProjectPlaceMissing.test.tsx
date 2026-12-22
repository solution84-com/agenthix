// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ q: {} as Record<string, unknown>, facts: {} as Record<string, unknown>, asked: [] as string[], role: 'MEMBER', refetch: vi.fn(), takeOver: vi.fn(), navigate: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, _args: unknown, opts?: { enabled?: boolean }) => (h.asked.push(op), op === 'getUserSettings')
    ? { data: { role: h.role } }
    : opts?.enabled === false ? { data: undefined, isLoading: false, refetch: h.refetch, dataUpdatedAt: 0 }
    : { refetch: h.refetch, dataUpdatedAt: 0, ...(op === 'getProjectFacts' ? h.facts : h.q) },
  useAction: () => h.takeOver,
  getProjectFacts: 'getProjectFacts',
  getUserSettings: 'getUserSettings',
  takeOverProject: 'takeOverProject',
}))
vi.mock('react-router', async (actual) => ({ ...(await actual<typeof import('react-router')>()), useParams: () => ({ key: 'WEB' }), useNavigate: () => h.navigate, Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a> }))
vi.mock('../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

import { ProjectPlaceMissing, type ProjectRead } from '../ProjectPlaceMissing'

/** The page's own read, as `useProjectPlace` hands it. */
const read = () => ({ data: undefined, error: null, isLoading: false, dataUpdatedAt: 0, refetch: h.refetch, ...h.q }) as ProjectRead

afterEach(() => { cleanup(); h.refetch.mockReset(); h.takeOver.mockReset(); h.navigate.mockReset(); h.role = 'MEMBER'; h.facts = {} })

describe('a project screen with no project @SC-1937', () => {
  it('says the project could not be read, with Try again, when the read failed without an answer', () => {
    h.q = { data: undefined, error: new Error('network'), isLoading: false }
    render(<ProjectPlaceMissing read={read()} />)
    expect(screen.getByText('The project could not be read')).toBeTruthy()
    expect(screen.queryByText('There is no project WEB here')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.refetch).toHaveBeenCalled()
  })

  it('reads the project nowhere itself: two readers of a failed query start each other again, and the page waits for ever', () => {
    h.asked = []
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    render(<ProjectPlaceMissing read={read()} />)
    expect([...new Set(h.asked)].sort()).toEqual(['getProjectFacts', 'getUserSettings'])
  })

  it('only waits when handed no read', () => {
    render(<ProjectPlaceMissing />)
    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('says not found for a final answer, without Try again', () => {
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    render(<ProjectPlaceMissing read={read()} />)
    expect(screen.getByRole('heading', { name: 'There is no project WEB here' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('to an org admin, a project they are not in shows its facts and the take-over, nothing else (spaces S9b, N21a) @SR13 @SC-2318', async () => {
    h.role = 'ADMIN'
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    h.facts = { data: {
      id: 'p1', key: 'AUD', name: '2027 audit', space: { id: 's1', key: 'finance', name: 'Finance' },
      admins: [{ userId: 'u3', name: 'Sam Ray', handle: 'sam', avatarUrl: null, state: 'active' }],
      memberCount: 4, lastActivityAt: new Date().toISOString(),
    }, isLoading: false }
    h.takeOver.mockResolvedValue({ ok: true, key: 'AUD', alreadyAdmin: false })
    render(<ProjectPlaceMissing read={read()} />)
    // Each fact labelled where it can be seen, lined up with the title.
    const facts = within(screen.getByTestId('fact-lines'))
    const pairs = facts.getAllByRole('term').map(t => `${t.textContent}: ${t.nextElementSibling?.textContent}`)
    expect(pairs.slice(0, 4)).toEqual(['Space: Finance', 'Key: AUD', 'Admin: Sam Ray', 'Members: 4'])
    expect(pairs[4]).toMatch(/^Last active: /)
    expect(facts.getAllByRole('term').every(t => !t.className.includes('sr-only'))).toBe(true)
    expect(screen.getByTestId('fact-page-body').className).not.toMatch(/mx-auto|max-w/)
    expect(screen.queryByText('There is no project WEB here')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Take over administration…' }))
    expect(screen.getByText('You become an admin of 2027 audit. Its members are told, and you can then read and change everything in it.')).toBeTruthy()
    expect(h.takeOver).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }))
    await waitFor(() => expect(h.takeOver).toHaveBeenCalledWith({ projectId: 'p1' }))
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/projects/AUD'))
  })

  it('says a take-over that failed in the attention dialog, with Try again', async () => {
    h.role = 'ADMIN'
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    h.facts = { data: { id: 'p1', key: 'AUD', name: '2027 audit', space: { id: 's1', key: 'f', name: 'Finance' }, admins: [], memberCount: 1, lastActivityAt: new Date().toISOString() }, isLoading: false }
    h.takeOver.mockRejectedValue(Object.assign(new Error('Only an organisation admin takes over a project. Nothing was changed.'), { statusCode: 403 }))
    render(<ProjectPlaceMissing read={read()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Take over administration…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }))
    expect(await screen.findByText('You did not take over 2027 audit')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(h.navigate).not.toHaveBeenCalled()
  })

  it('keeps the failed take-over dialog while the failed press makes the page read the project again (usability round 1)', async () => {
    h.role = 'ADMIN'
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    h.facts = { data: { id: 'p1', key: 'AUD', name: '2027 audit', space: { id: 's1', key: 'f', name: 'Finance' }, admins: [], memberCount: 1, lastActivityAt: new Date().toISOString() }, isLoading: false }
    h.takeOver.mockRejectedValue(new Error('network'))
    const { rerender } = render(<ProjectPlaceMissing read={read()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Take over administration…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }))
    expect(await screen.findByText('You did not take over 2027 audit')).toBeTruthy()
    // The re-read after the press: the project's read starts again with no answer, as React Query does with no data.
    h.q = { data: undefined, error: null, isLoading: true }
    rerender(<ProjectPlaceMissing read={read()} />)
    expect(screen.getByText('You did not take over 2027 audit')).toBeTruthy()
    expect(screen.queryByText('Loading…')).toBeNull()
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    rerender(<ProjectPlaceMissing read={read()} />)
    expect(screen.getByText('You did not take over 2027 audit')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('to someone who is not an org admin, a project they cannot see is not found, and its facts are never asked for', () => {
    h.q = { data: undefined, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), isLoading: false }
    h.facts = { data: { id: 'p1', key: 'AUD', name: '2027 audit' } }
    render(<ProjectPlaceMissing read={read()} />)
    expect(screen.getByRole('heading', { name: 'There is no project WEB here' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Take over administration…' })).toBeNull()
  })
})
