/**
 * A space's menu drawn as the Spaces panel draws it, its switcher, and the spaces the server reads: what
 * SpaceSwitcher.test.tsx and SpaceSwitcherMenu.test.tsx share. Each test file mocks the switcher's pieces itself.
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { SpaceSwitcherButton } from '../SpaceSwitcher'
import { PlaceSections } from '../PlacePanel'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { spaceNavOf } from '../spaceNav'
import { reads } from './spaceSwitcherFakes'

export const spaces = [
  { id: 'own', key: 'person-u1', name: 'Dana', kind: 'PERSON', myRole: null, myProjectCount: 1 },
  { id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', myRole: null },
  { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', myRole: 'ADMIN', myProjectCount: 0 },
  { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', myRole: null, myProjectCount: 1 },
]
export const member = spaceNavOf({ id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', sections: ['overview', 'projects', 'people', 'settings'] }, 'projects')

export function Where() {
  const { pathname } = useLocation()
  return <output data-testid="where">{pathname}</output>
}

/** A space's menu as the Spaces panel draws it (its name ▾ and its sections); the panel's own frame is the slot's tests'. */
export function SpaceMenu({ nav }: { nav: PlaceNav }) {
  return (
    <nav aria-label={`${nav.name} menu`}>
      <SpaceSwitcherButton currentId={nav.id} label={`${nav.name}, switch space`} className="">{nav.name}</SpaceSwitcherButton>
      <PlaceSections nav={nav} />
    </nav>
  )
}
export const showMenu = (nav = member) => render(
  <MemoryRouter initialEntries={['/spaces/shop/projects']}><SpaceMenu nav={nav} /><Where /></MemoryRouter>,
)
export const openSwitcher = () => fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
export const switcher = () => within(screen.getByRole('dialog', { name: 'Switch space' }))
export const rowsOf = (heading: string) => within(switcher().getByRole('region', { name: heading })).getAllByRole('link').map((l) => l.textContent)
export const spacePin = (space: string) => ({ id: `pin-${space}`, kind: 'SPACE', itemId: space, name: space, href: `/spaces/${space}`, avatarUrl: null })
/** What HQ answers for the space switcher's Recent: the spaces opened, newest first. */
export const opened = (...ids: string[]) => { reads.recent = { data: { pinned: [], recent: ids.map((id) => ({ id })), nextCursor: null, unanswered: [] } } }

/** Each test's start, as a `beforeEach`: the spaces read, nothing pinned or opened, nothing pressed. */
export function resetReads() {
  reads.spaces = { data: spaces }
  reads.pins = { data: [] }
  reads.recent = { data: { pinned: [], recent: [], nextCursor: null, unanswered: [] } }
  reads.asked = []
  reads.pressed = []
  reads.refetch.mockReset()
  reads.refetchRecent.mockReset()
  localStorage.clear()
}
