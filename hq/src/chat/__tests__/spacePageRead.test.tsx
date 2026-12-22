// @vitest-environment jsdom
/** Your space says what could not be read, with Try again, and never waits on Loading… for ever. */
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

type Read = { data?: unknown; error?: unknown }
const h = vi.hoisted(() => ({ personal: {} as Read, project: {} as Read, tried: [] as string[] }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getMyPersonalProject: 'getMyPersonalProject',
  useQuery: () => ({ data: h.personal.data, error: h.personal.error ?? null, refetch: () => h.tried.push('personal') }),
}))
vi.mock('../../projects/place/useProjectPlace', () => ({
  useProjectPlace: () => ({
    project: h.project.data, place: h.project.data ? { homePath: '/space' } : undefined,
    read: { data: h.project.data, error: h.project.error ?? null, refetch: () => h.tried.push('project') },
  }),
}))
vi.mock('../../shared/layouts/AppLayout', () => ({ AppLayout: ({ breadcrumbs, children }: { breadcrumbs: { label: string }[]; children: ReactNode }) => <><h1>{breadcrumbs[0]!.label}</h1>{children}</> }))
vi.mock('../../places/components/PlaceScreen', () => ({ PlaceScreen: () => <span>the space</span> }))
vi.mock('../../places/components/PlaceMobileHeader', () => ({ PlaceMobileHeader: () => null }))
vi.mock('../pages/ChatPage', () => ({ SpaceConversations: () => null }))

import { SpacePage } from '../pages/SpacePage'
import { READ_FAILURES } from '../../shared/testing/readFailures'

const show = () => render(<MemoryRouter><SpacePage /></MemoryRouter>)
const known = { data: { key: 'ME' } }
const space = { data: { personalSpace: true } }

beforeEach(() => { h.personal = {}; h.project = {}; h.tried = [] })
afterEach(cleanup)

describe('Your space when it cannot be read @SC-507 @SC-1929', () => {
  it.each(READ_FAILURES)('%s, for either of its reads', (_, error, words, again) => {
    for (const which of ['personal', 'project'] as const) {
      h.personal = known
      h.project = {}
      h[which] = { error }
      show()
      expect(screen.getByRole('heading', { name: 'Your space' })).toBeTruthy()
      expect(screen.queryByText('Loading…')).toBeNull()
      expect(screen.getByRole('status').textContent).toBe(again ? `Your space could not be read${words}Try again` : words)
      cleanup()
    }
  })

  it.each(['personal', 'project'] as const)('Try again reads what failed: %s', (which) => {
    h.personal = known
    h[which] = { error: new TypeError('Failed to fetch') }
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.tried).toEqual([which])
  })

  it('waits while it is read, and stays on screen when a later read fails', () => {
    show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    cleanup()
    h.personal = known
    h.project = { ...space, error: new TypeError('Failed to fetch') }
    show()
    expect(screen.getByText('the space')).toBeTruthy()
  })
})
