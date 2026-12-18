// @vitest-environment jsdom
/** All spaces and New space (spaces-screens.md N8, N9, §6). */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { PRIYA, SAM } from './spaceFixtures'

type Read = { data?: unknown; error?: unknown; isLoading?: boolean }
const h = vi.hoisted(() => ({ spaces: {} as Read, role: 'MEMBER', calls: [] as unknown[], fail: null as Error | null, noAdmin: {} as Read, noAdminAsked: false }))

vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string, _args?: unknown, opts?: { enabled?: boolean }) => {
    const asked = q === 'getSpacesWithNoAdmin' && opts?.enabled !== false
    if (asked) h.noAdminAsked = true
    const r: Read = q === 'getSpaces' ? h.spaces : q === 'getUserSettings' ? { data: { role: h.role } } : asked ? h.noAdmin
      : q === 'getOrgPeopleToChoose' ? { data: { people: [{ id: 'u-sam', name: 'Sam', avatarUrl: null }], more: false } } : {}
    return { data: r.data, error: r.error ?? null, isLoading: !!r.isLoading, dataUpdatedAt: Date.now(), refetch: vi.fn() }
  },
  useAction: () => async (args: { key: string }) => {
    h.calls.push(args)
    if (h.fail) throw h.fail
    return { id: 's-new', name: 'Shop', key: args.key, description: null }
  },
  getSpaces: 'getSpaces', getUserSettings: 'getUserSettings', getSpacesWithNoAdmin: 'getSpacesWithNoAdmin', getOrgPeopleToChoose: 'getOrgPeopleToChoose', createSpace: 'createSpace',
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u-robin' } }) }))
vi.mock('../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => <span /> }))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()),
  // ui's own lucide-react resolves another React here; the search box is not what these tests are about.
  SearchField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children, title, action }: { children: React.ReactNode; title?: string; action?: React.ReactNode }) => <div><h1>{title}</h1>{action}{children}</div>,
}))

import { AllSpacesPage } from '../AllSpacesPage'

function Where() { return <output data-testid="where">{useLocation().pathname}</output> }
const show = () => render(
  <MemoryRouter initialEntries={['/spaces']}><Routes><Route path="*" element={<AllSpacesPage />} /></Routes><Where /></MemoryRouter>,
)
const team = (name: string, standing: string, over: object = {}) => ({
  id: `s-${name}`, name, key: name.toLowerCase(), kind: 'TEAM', description: `${name} things`, standing, myRole: null, admins: [SAM, PRIYA], ...over,
})
const SPACES = [
  { id: 's-me', name: 'Robin', key: 'person-u-robin', kind: 'PERSON', description: null, standing: 'member', myRole: null, admins: [], myProjectCount: 1 },
  team('Finance', 'member', { myRole: 'MEMBER', myProjectCount: 2 }),
  team('Leadership', 'neither'),
  team('Shop', 'throughProject', { myProjectCount: 1 }),
]
const cards = () => screen.getAllByTestId('space-card').map(c => c.getAttribute('aria-label'))

beforeEach(() => { h.spaces = { data: SPACES }; h.role = 'MEMBER'; h.calls = []; h.fail = null; h.noAdmin = {}; h.noAdminAsked = false })
afterEach(cleanup)

describe('All spaces (N8) @SC-2298', () => {
  it('shows Your space first, then every team space with its admins and what the viewer has there', () => {
    show()
    expect(cards()).toEqual(['Your space', 'Finance', 'Leadership', 'Shop'])
    expect(screen.getByRole('link', { name: 'Your space' }).getAttribute('href')).toBe('/space')
    expect(screen.getByRole('link', { name: 'Finance' }).textContent).toContain('A member')
    expect(screen.getByRole('link', { name: 'Shop' }).textContent).toContain('In 1 project')
    const leadership = screen.getByRole('link', { name: 'Leadership' }).textContent!
    expect(leadership).toContain('Admins: Sam, Priya.')
    expect(leadership).not.toMatch(/member|project/i)
  })

  it('draws Your space’s description as every space’s, in one tone', () => {
    show()
    const tones = new Set(screen.getAllByTestId('space-description').map(d => d.className))
    expect(screen.getAllByTestId('space-description')).toHaveLength(4)
    expect(tones.size).toBe(1)
  })

  it('shows "No admin" on a team space with none to org admins only (S8)', () => {
    const lonely = [...SPACES, team('Gardens', 'neither', { admins: [] })]
    h.spaces = { data: lonely }
    h.noAdmin = { data: [{ id: 's-Gardens', name: 'Gardens', key: 'gardens' }] }
    show()
    expect(screen.getByRole('link', { name: 'Gardens' }).textContent).not.toMatch(/admin/i)
    expect(h.noAdminAsked).toBe(false)
    cleanup()
    h.role = 'ADMIN'
    show()
    expect(screen.getByRole('link', { name: 'Gardens' }).textContent).toContain('No admin.')
    expect(screen.getByRole('link', { name: 'Finance' }).textContent).not.toContain('No admin')
    expect(screen.getByRole('link', { name: 'Your space' }).textContent).not.toContain('No admin')
  })

  it('never puts a person space’s key in an address', () => {
    show()
    expect(screen.getAllByRole('link').some(l => l.getAttribute('href')?.includes('person-'))).toBe(false)
  })

  it('offers New space to org admins only', () => {
    show()
    expect(screen.queryByRole('button', { name: 'New space' })).toBeNull()
    cleanup()
    h.role = 'ADMIN'
    show()
    expect(screen.getByRole('button', { name: 'New space' })).toBeTruthy()
  })

  it('says loading, a failed read with Try again, and no team spaces yet @SC-2321', () => {
    h.spaces = { isLoading: true }
    show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    cleanup()
    h.spaces = { error: new Error('down') }
    show()
    expect(screen.getByText('The spaces could not be read')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    cleanup()
    h.spaces = { data: [SPACES[0]] }
    show()
    expect(screen.getByText('No team spaces yet.')).toBeTruthy()
  })
})

describe('New space (N9) @SC-2303', () => {
  const open = () => { h.role = 'ADMIN'; show(); fireEvent.click(screen.getByRole('button', { name: 'New space' })) }

  it('suggests the key from the name, starts with its maker as admin, needs an admin, says who manages it, and opens the new space', async () => {
    open()
    expect(screen.getByText(/Its admins add its people and create its projects/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Shop & Sales' } })
    expect((screen.getByLabelText('Key') as HTMLInputElement).value).toBe('shop-sales')
    const create = screen.getByRole('button', { name: 'Create space' }) as HTMLButtonElement
    expect(create.disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Remove You' }))
    expect(create.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Sam' }))
    expect(create.disabled).toBe(false)
    fireEvent.click(create)
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/spaces/shop-sales'))
    expect(h.calls).toEqual([{ name: 'Shop & Sales', key: 'shop-sales', description: null, adminIds: ['u-sam'] }])
  })

  it('refuses a reserved key under the field, and refuses a taken key under the same field, with no Try again', async () => {
    open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'General' } })
    expect(screen.getByText(/kept for the spaces hq makes itself/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'shop' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sam' }))
    h.fail = Object.assign(new Error('The key "shop" is already in use by another space. Choose a different key. Nothing was changed.'), { statusCode: 409 })
    fireEvent.click(screen.getByRole('button', { name: 'Create space' }))
    expect(await screen.findByText(/already in use by another space/)).toBeTruthy()
    expect(screen.queryByTestId('attention-text')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.getByLabelText('Name')).toBeTruthy()
  })
})
