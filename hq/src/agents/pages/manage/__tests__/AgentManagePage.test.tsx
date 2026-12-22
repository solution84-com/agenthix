// @vitest-environment jsdom
/** An agent's page whose details could not be read: its site's silence is said as the site's, HQ's as HQ's. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { READ_FAILURES } from '../../../../shared/testing/readFailures'
import { saysNotFound } from '../../../../notFound/notFoundWords'

const h = vi.hoisted(() => ({ detail: {} as Record<string, unknown>, refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getAgentByHandle: 'getAgentByHandle', getAgentDetail: 'getAgentDetail', getAgentUsage: 'getAgentUsage',
  updateAgent: 'x', stopAgent: 'x', deleteAgent: 'x', exportAgent: 'x',
  useAction: () => vi.fn(),
  useQuery: (name: string) => ({
    data: name === 'getAgentByHandle' ? { id: 'a1' } : undefined, error: null, dataUpdatedAt: 0, refetch: h.refetch,
    ...(name === 'getAgentDetail' ? h.detail : {}),
  }),
}))
vi.mock('../../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('../ManageGate', () => ({ ManageGate: ({ children }: { children: React.ReactNode }) => <>{children}</>, useOrgAdminState: () => 'admin' }))
vi.mock('../ManageEditors', () => ({ ManageEditors: () => null }))
vi.mock('../ManageProjects', () => ({ ManageProjects: () => null }))
vi.mock('../../../../shared/pictures/picker', () => ({ PicturePicker: () => null }))
vi.mock('../../../../shared/pictures/picker/useSavePictures', () => ({ useSavePictures: () => vi.fn() }))
vi.mock('../../../../shared/pictures/InspectPicture', () => ({ InspectPicture: () => null }))
vi.mock('../../../../shared/hooks/useAgentImageUrl', () => ({ useAgentImageUrl: () => null }))

import { AgentManagePage } from '../AgentManagePage'

const open = () => render(
  <MemoryRouter initialEntries={['/admin/agents/ada']}>
    <Routes><Route path="/admin/agents/:handle" element={<AgentManagePage />} /></Routes>
  </MemoryRouter>,
)
beforeEach(() => { h.detail = {}; h.refetch.mockReset() })
afterEach(cleanup)

describe('an agent\'s page whose details could not be read @SC-344', () => {
  it('says the site did not answer, never HQ, with Try again', () => {
    h.detail = { error: Object.assign(new Error('Execution Site "studio" is unreachable'), { statusCode: 503 }) }
    open()
    expect(screen.getByText('The agent could not be read')).toBeTruthy()
    expect(screen.getByText('Execution Site "studio" is unreachable')).toBeTruthy()
    expect(screen.queryByText(/HQ did not answer/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.refetch).toHaveBeenCalled()
  })

  it.each(READ_FAILURES)('says %s in its own words', (_name, error, words, canRetry) => {
    h.detail = { error }
    const { container } = open()
    // An agent that is not there, or not this person's to see, is the not-found page.
    expect(container.textContent).toContain(saysNotFound(error) ? 'There is no agent @ada here' : words)
    expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(canRetry)
  })
})
