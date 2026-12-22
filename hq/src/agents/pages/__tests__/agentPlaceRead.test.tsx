// @vitest-environment jsdom
/** An agent's page that cannot be read says "Not found" only when HQ said so. */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const h = vi.hoisted(() => ({ error: null as unknown, isLoading: false }))
vi.mock('../place/useAgentPlace', () => ({ useAgentPlace: () => ({ view: undefined, place: undefined, isLoading: h.isLoading, error: h.error, retry: vi.fn() }) }))
vi.mock('../place/AgentConversations', () => ({ AgentConversations: () => null }))
vi.mock('../../../places/components/PlaceScreen', () => ({ PlaceScreen: () => null }))
vi.mock('../../../places/components/PlaceMobileHeader', () => ({ PlaceMobileHeader: () => null }))
vi.mock('../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ breadcrumbs, children }: { breadcrumbs: { label: string }[]; children: ReactNode }) => <><nav>{breadcrumbs.map(b => b.label).join(' / ')}</nav>{children}</> }))

import { AgentPlacePage } from '../AgentPlacePage'
import { saysNotFound } from '../../../notFound/notFoundWords'
import { READ_FAILURES } from '../../../shared/testing/readFailures'

const show = () => render(<MemoryRouter><AgentPlacePage /></MemoryRouter>)
const path = () => screen.getByRole('navigation').textContent

afterEach(cleanup)

describe('an agent’s page that cannot be read @SC-1929 @SC-1937', () => {
  it.each(READ_FAILURES)('%s', (_name, error, words) => {
    h.error = error
    show()
    if (saysNotFound(error)) {
      expect(path()).toBe('Agents / Not found')
      expect(screen.getByRole('heading').textContent).toMatch(/^There is no agent /)
      return
    }
    expect(path()).toBe('Agents / Agent')
    expect(screen.getByRole('status').textContent).toContain(words)
  })

  it('says nothing while it is read', () => {
    h.error = null
    h.isLoading = true
    show()
    expect(path()).toBe('Agents / …')
  })
})
