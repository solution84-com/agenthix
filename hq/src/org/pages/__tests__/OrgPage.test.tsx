// @vitest-environment jsdom
/** The Organisation page: the identity and the workplace for everyone; an admin also has Manage, and nothing that manages is on the page. */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const ops = vi.hoisted(() => ({ role: 'ADMIN' as string | undefined, failed: {} as Record<string, Record<string, unknown>> }))
const IDENTITY = { id: 'o1', name: 'Acme Corp', handle: 'acmecorp', vision: 'Software that helps small shops sell online.', mission: 'Give every shop the tools of a large retailer.', avatarUrl: null, coverUrl: null, since: new Date('2026-03-04') }
vi.mock('wasp/client/operations', () => ({
  useQuery: (query: string) => ({ data: query === 'getOrgIdentity' ? IDENTITY : query === 'getUserSettings' ? (ops.role ? { role: ops.role } : undefined) : undefined, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn(), ...ops.failed[query] }),
  useAction: () => vi.fn(),
  getOrgIdentity: 'getOrgIdentity', getUserSettings: 'getUserSettings', uploadOrgImage: 'u', removeOrgImage: 'r', savePictures: 'savePictures',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('../../../shared/components/AuthedImg', () => ({ AuthedImg: () => null }))
vi.mock('../../components/WorkplaceSection', () => ({ WorkplaceSection: () => <section>the workplace</section> }))
vi.mock('../../components/OrgIdentityDialog', () => ({ OrgIdentityDialog: () => null }))

import { OrgPage } from '../OrgPage'
import { READ_FAILURES } from '../../../shared/testing/readFailures'

const show = () => render(<MemoryRouter><OrgPage /></MemoryRouter>)
beforeEach(() => { ops.role = 'ADMIN'; ops.failed = {} })
afterEach(cleanup)

describe('the Organisation page @SC-661', () => {
  it('opens with the identity: name, handle, since, vision and mission', () => {
    show()
    expect(screen.getByRole('heading', { name: 'Acme Corp' })).toBeTruthy()
    expect(screen.getByText(/@acmecorp · on Agenthix since March 2026/)).toBeTruthy()
    expect(screen.getByText('Software that helps small shops sell online.')).toBeTruthy()
    expect(screen.getByText(/Mission: Give every shop/)).toBeTruthy()
  })

  it('shows an admin the identity, the workplace, Edit, Change cover and Manage, and none of what manages', () => {
    show()
    expect(screen.getByText('the workplace')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Change cover/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Manage' }).getAttribute('href')).toBe('/admin')
    for (const gone of ['needs attention', 'today', 'where it runs', 'settings']) expect(screen.queryByText(gone)).toBeNull()
  })

  it('shows a member the identity and the workplace, and nothing to change or manage', () => {
    ops.role = 'MEMBER'
    show()
    expect(screen.getByText('the workplace')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Manage' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Change cover/ })).toBeNull()
  })

  it('has no cover pattern, chips or Teams / Members / About tabs', () => {
    show()
    expect(screen.queryByRole('button', { name: /^(Teams|Members|About)$/i })).toBeNull()
  })
})

describe('the Organisation page when its reads fail @SC-1929 @SC-1930', () => {
  it.each(READ_FAILURES)('%s of the identity is said in its place, with the workplace still there', (_, error, words) => {
    ops.failed.getOrgIdentity = { data: undefined, error }
    show()
    expect(screen.getByRole('status').textContent).toContain(words)
    expect(screen.queryByRole('heading', { name: 'Organisation' })).toBeNull()
    expect(screen.getByText('the workplace')).toBeTruthy()
  })

  it('says when it is not known whether the person may change it, rather than showing them no Edit', () => {
    ops.failed.getUserSettings = { data: undefined, error: new TypeError('Failed to fetch') }
    show()
    expect(screen.getByRole('status').textContent).toBe('What you may change here could not be read. Try again')
    expect(screen.getByRole('heading', { name: 'Acme Corp' })).toBeTruthy()
  })

  it('keeps an old identity and says how old it is', () => {
    ops.failed.getOrgIdentity = { error: new TypeError('Failed to fetch'), dataUpdatedAt: Date.now() - 300_000 }
    show()
    expect(screen.getByRole('heading', { name: 'Acme Corp' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
  })
})
