/**
 * What the phone drawer's tests share (PhoneDrawer.test.tsx, PhoneDrawerPlaces.test.tsx): the shell on a phone at an
 * address, reading the drawer, and the server's answers each test starts from. Each test file mocks the shell's pieces
 * itself.
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { NavDrawerProvider } from '../../../context/NavDrawerContext'
import { AppSidebar } from '../../AppSidebar'
import { MenuButton } from '../../../layouts/TopBar'
import { PlaceDrillMobileHeader } from '../../../../places/components/PlaceDrillMobileHeader'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { resetServer, server, shopView, yourView } from '../../slot/__tests__/slotFakes'

export function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

/** The shell on a phone: the top bar's ☰ (or, inside a place, its own header), the drawer, and the address. */
export function Shell({ navOf }: { navOf: (path: string) => PlaceNav | null }) {
  const { pathname } = useLocation()
  const nav = navOf(pathname)
  return (
    <>
      {nav ? <PlaceDrillMobileHeader nav={nav} backHref="/projects" /> : <MenuButton />}
      <AppSidebar placeNav={nav} wide={false} />
      <Where />
    </>
  )
}

export const show = (at = '/', navOf: (path: string) => PlaceNav | null = () => null) => render(
  <MemoryRouter initialEntries={[at]}><NavDrawerProvider><Shell navOf={navOf} /></NavDrawerProvider></MemoryRouter>,
)

export const drawer = () => screen.getByRole('navigation', { name: 'Main' })
export const inDrawer = () => within(drawer())
export const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
export const row = (name: string) => inDrawer().getByRole('button', { name })
export const where = () => screen.getByTestId('where').textContent
export const isOpen = () => drawer().className.split(' ').includes('translate-x-0')
export const layer = () => drawer().getAttribute('data-layer')

/** Each test's start, as a `beforeEach`: a 390 px window, and the server's answers for Dana. */
export function onAPhone() {
  window.innerWidth = 390
  localStorage.clear()
  resetServer()
  server.data.getPins = []
  for (const kind of ['PROJECT', 'SPACE']) server.data[`getPanelList:${kind}`] = { pinned: [], recent: [], nextCursor: null, unanswered: [] }
  server.data.getProjects = [
    { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true },
    { id: 'p2', key: 'WEB', name: 'Website relaunch', isMember: true },
  ]
  // The Projects layer before any project is its list panel (L10): what the person pinned or opened.
  server.data['getPanelList:PROJECT'] = {
    pinned: [],
    recent: [['p1', 'AGX', 'Agenthix'], ['p2', 'WEB', 'Website relaunch']].map(([id, key, name]) =>
      ({ id, name, href: `/projects/${key}`, projectKey: key, projectName: name, openedAt: new Date().toISOString() })),
    nextCursor: null, unanswered: [],
  }
  server.data.getProjectSpaces = []
  server.data.getSpaces = [{ ...yourView }, { ...shopView }]
  server.data['getSpace:yours'] = yourView
  server.data['getSpace:shop'] = shopView
  server.data.getAgents = [
    { id: 'a1', name: 'Kernel', handle: 'kernel', role: null, avatarUrl: null, isKernel: true, approval: 'deferred' },
    { id: 'a2', name: 'Writer', handle: 'writer', role: null, avatarUrl: null, isKernel: false, approval: 'deferred' },
  ]
}
