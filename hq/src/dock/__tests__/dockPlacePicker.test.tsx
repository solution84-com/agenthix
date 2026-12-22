// @vitest-environment jsdom
/** The Conversations list's place finder when its reads fail: it says so, and every place can still be chosen. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

type Read = { data?: unknown; error?: unknown }
const h = vi.hoisted(() => ({ reads: {} as Record<string, Read>, tried: [] as string[] }))
vi.mock('wasp/client/operations', () => ({
  getPins: 'getPins', getProjects: 'getProjects', getPanelList: 'getPanelList',
  useQuery: (q: string) => ({ data: h.reads[q]?.data, error: h.reads[q]?.error ?? null, refetch: () => h.tried.push(q) }),
}))

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('../../shared/components/AuthedImg', () => ({ AuthedImg: () => null }))

import { DockPlacePicker } from '../DockPlacePicker'

const web = { id: 'p1', key: 'WEB', name: 'Website', isMember: true, myRole: 'MEMBER', personalOwnerId: null, seesWork: true }

beforeEach(() => { h.reads = { getPins: { data: [] }, getProjects: { data: [web] } }; h.tried = [] })
afterEach(cleanup)

describe('the place finder when Recent cannot be read @SC-1929', () => {
  it('says so under Recent, with Try again, and every place is still offered', () => {
    h.reads.getPanelList = { error: new TypeError('Failed to fetch') }
    render(<DockPlacePicker place={{ kind: 'all' }} onChoose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /choose a place/ }))
    const recent = within(screen.getByRole('region', { name: 'Recent' }))
    expect(recent.getByRole('status').textContent).toBe('Recent could not be read. Try again')
    fireEvent.click(recent.getByRole('button', { name: 'Try again' }))
    expect(h.tried).toEqual(['getPanelList'])
    fireEvent.click(screen.getByRole('button', { name: 'All projects…' }))
    expect(within(screen.getByRole('region', { name: 'All projects' })).getByText('Website')).toBeTruthy()
  })

  it('says nothing of Recent while it is read', () => {
    render(<DockPlacePicker place={{ kind: 'all' }} onChoose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /choose a place/ }))
    expect(screen.queryByRole('region', { name: 'Recent' })).toBeNull()
  })
})
