// @vitest-environment jsdom
/**
 * On a space's address the shell draws the space's menu from the server's view of it (N4, N5), on a phone its place
 * header with the drawer (N24), and keeps it as the space last opened; the rail's Spaces opens that space after
 * checking it with the server, else Your space (N3).
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { PlaceNav } from '../placeNavTypes'

const server = vi.hoisted(() => ({
  views: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  listed: undefined as unknown,
  spaces: vi.fn(),
  listOp: null as unknown,
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: undefined }) }))
vi.mock('wasp/client/operations', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSpace: 'getSpace',
  getSpaces: (server.listOp = () => server.spaces()),
  useQuery: (q: string, args?: { key: string | null }) => q === 'getSpace'
    ? { data: server.views[args?.key ?? 'yours'], error: server.errors[args?.key ?? 'yours'] ?? null }
    : { data: q === server.listOp ? server.listed : undefined, error: null },
}))
vi.mock('../../components/AppSidebar', () => ({
  AppSidebar: ({ placeNav }: { placeNav: PlaceNav | null }) => (
    <nav data-testid="sidebar" data-kind={placeNav?.kind ?? ''} data-name={placeNav?.name ?? ''} data-pending={placeNav?.pending ? 'yes' : ''}>{placeNav?.sections.map((s) => `${s.label} ${s.href}`).join(', ')}</nav>
  ),
}))
vi.mock('../MobileHeader', () => ({ MobileHeader: () => <header data-testid="plain-header" /> }))
vi.mock('../../../places/components/PlaceDrillMobileHeader', () => ({
  PlaceDrillMobileHeader: ({ nav }: { nav: PlaceNav }) => <header data-testid="place-header">{nav.name}</header>,
}))
vi.mock('../ShellPanelHost', () => ({ ShellPanelHost: () => null }))
vi.mock('../ShellNotices', () => ({ ShellNotices: () => null }))
vi.mock('../VoiceBar', () => ({ VoiceBar: () => null }))
vi.mock('../../../dock/useDockWidth', () => ({ useDockWidth: () => 'wide' }))

import { RootShell } from '../RootShell'
import { AppShell } from '../AppShell'
import { AppLayout } from '../AppLayout'
import { NavDrawerProvider } from '../../context/NavDrawerContext'
import { MainNavLink, MAIN_LINKS } from '../../components/sidebar/mainNav'
import { readLastSpace } from '../../components/sidebar/spaceChoices'

const shop = { id: 's1', key: 'shop', name: 'Shop', kind: 'TEAM', sections: ['overview', 'projects', 'people', 'settings'] }
const lead = { id: 's2', key: 'leadership', name: 'Leadership', kind: 'TEAM', sections: ['overview'] }
const yours = { id: 's0', key: 'person-u1', name: 'Dana', kind: 'PERSON', sections: ['overview', 'projects', 'settings'] }

function Where() {
  const { pathname } = useLocation()
  return <output data-testid="where">{pathname}</output>
}

const page = (nav?: PlaceNav) => <AppShell breadcrumbs={[{ label: 'Page' }]} placeNav={nav}><p>page</p></AppShell>

function renderAt(at: string, element = page()) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <NavDrawerProvider>
        <RootShell>
          <Routes><Route path="*" element={element} /></Routes>
        </RootShell>
        <Where />
      </NavDrawerProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  server.views = { shop, leadership: lead, yours }
  server.errors = {}
  server.listed = undefined
  server.spaces.mockReset()
  localStorage.clear()
})
afterEach(cleanup)

describe('a space’s menu from its address @SC-2299', () => {
  it('a member of Shop on its People: the four sections, at their addresses, and the place header on a phone', () => {
    renderAt('/spaces/shop/people')
    expect(screen.getByTestId('sidebar').dataset.kind).toBe('spaceGroup')
    expect(screen.getByTestId('sidebar').textContent).toBe(
      'Overview /spaces/shop, Projects /spaces/shop/projects, People /spaces/shop/people, Settings /spaces/shop/settings',
    )
    expect(screen.getByTestId('place-header').textContent).toBe('Shop')
    expect(screen.queryByTestId('plain-header')).toBeNull()
  })

  it('a space the viewer is not in, framed as the space pages are (AppLayout): its Overview alone, and the phone’s place header', () => {
    renderAt('/spaces/leadership', <AppLayout breadcrumbs={[{ label: 'Spaces', href: '/spaces' }, { label: 'Leadership' }]} title="Leadership"><p>page</p></AppLayout>)
    expect(screen.getByTestId('place-header').textContent).toBe('Leadership')
    expect(screen.getByTestId('sidebar').textContent).toBe('Overview /spaces/leadership')
  })

  it('Your space’s sections: Overview, Projects, Settings at /space', () => {
    renderAt('/space/projects')
    expect(screen.getByTestId('sidebar').textContent).toBe('Overview /space, Projects /space/projects, Settings /space?tool=settings')
  })

  it('no menu when the space is not there for the viewer: the page says Not found', () => {
    server.errors = { nowhere: Object.assign(new Error('Not found'), { statusCode: 404 }) }
    renderAt('/spaces/nowhere')
    expect(screen.getByTestId('sidebar').dataset.kind).toBe('')
    expect(screen.getByTestId('plain-header')).toBeTruthy()
  })

  it('keeps the menu’s frame while the view is being read: its name from the list of spaces, its rows a skeleton (§6, design review S6) @SC-2321', () => {
    server.listed = [{ id: 's3', key: 'finance', name: 'Finance', kind: 'TEAM' }]
    renderAt('/spaces/finance/projects')
    const sidebar = screen.getByTestId('sidebar')
    expect(sidebar.dataset.kind).toBe('spaceGroup')
    expect(sidebar.dataset.name).toBe('Finance')
    expect(sidebar.dataset.pending).toBe('yes')
    expect(screen.getByTestId('place-header').textContent).toBe('Finance')
  })

  it('keeps the frame without rows when the read failed, so the page does not jump; the page says why @SC-2321', () => {
    server.errors = { finance: new Error('down') }
    renderAt('/spaces/finance')
    const sidebar = screen.getByTestId('sidebar')
    expect(sidebar.dataset.kind).toBe('spaceGroup')
    expect(sidebar.dataset.name).toBe('Spaces')
    expect(sidebar.dataset.pending).toBe('')
    expect(sidebar.textContent).toBe('')
  })

  it('a place the page hands the shell wins, so today’s Your space keeps its own menu', () => {
    const own: PlaceNav = { kind: 'space', id: null, name: 'Your space', homePath: '/space', avatarUrl: null, sections: [], current: 'overview' }
    renderAt('/spaces/shop', page(own))
    expect(screen.getByTestId('sidebar').dataset.kind).toBe('space')
  })

  it('keeps the space opened as the last one; Your space by its address', () => {
    renderAt('/spaces/shop/projects')
    expect(readLastSpace()).toEqual({ id: 's1', href: '/spaces/shop' })
    cleanup()
    renderAt('/space')
    expect(readLastSpace()).toEqual({ id: '', href: '/space' })
  })
})

describe('the rail’s Spaces (N1, N3) @SC-2301', () => {
  const SPACES = MAIN_LINKS.find((l) => l.label === 'Spaces')!
  const renderRail = () => render(
    <MemoryRouter initialEntries={['/']}>
      <Routes><Route path="*" element={<><MainNavLink link={SPACES} rail /><Where /></>} /></Routes>
    </MemoryRouter>,
  )
  const press = () => act(() => { fireEvent.click(screen.getByRole('link', { name: 'Spaces' })) })

  it('before any space is opened, opens Your space without asking the server', async () => {
    renderRail()
    await press()
    expect(screen.getByTestId('where').textContent).toBe('/space')
    expect(server.spaces).not.toHaveBeenCalled()
  })

  it('opens the space last opened, at its Overview, following its key by id', async () => {
    localStorage.setItem('lastSpace', JSON.stringify({ id: 's1', href: '/spaces/shop' }))
    server.spaces.mockResolvedValue([{ ...shop, key: 'store' }])
    renderRail()
    expect(screen.getByRole('link', { name: 'Spaces' }).getAttribute('href')).toBe('/spaces/shop')
    await press()
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/spaces/store'))
  })

  it('opens Your space when that space is no longer listed, or the check fails', async () => {
    localStorage.setItem('lastSpace', JSON.stringify({ id: 's1', href: '/spaces/shop' }))
    server.spaces.mockResolvedValue([yours])
    const first = renderRail()
    await press()
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/space'))
    first.unmount()
    server.spaces.mockRejectedValue(new Error('down'))
    renderRail()
    await press()
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/space'))
  })
})
