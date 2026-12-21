/**
 * What the slot's panels' tests share (slotPanels.test.tsx, slotSpacesPanels.test.tsx): the shell around a page at an
 * address, a switcher's answer, and reading the docked panel. Each test file mocks the shell's pieces itself.
 */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { AppSidebar } from '../../AppSidebar'
import type { PlaceNav } from '../../../layouts/placeNavTypes'

export function Go({ to }: { to: string }) {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(to)}>go {to}</button>
}

/** The shell around a page: the page's place is handed up as the root shell does. */
export function WithPath({ navOf }: { navOf: (path: string) => PlaceNav | null }) {
  const { pathname } = useLocation()
  return (
    <>
      <AppSidebar placeNav={navOf(pathname)} wide />
      <Go to="/library" />
      <Go to="/" />
      <Go to="/chat" />
      <Go to="/sessions/s1" />
      <Go to="/projects" />
    </>
  )
}

export function renderAt(at: string, navOf: (path: string) => PlaceNav | null = () => null) {
  return render(<MemoryRouter initialEntries={[at]}><WithPath navOf={navOf} /></MemoryRouter>)
}

/** What `getPanelList` answers for a switcher: the ids opened, newest first. */
export const recentOf = (...ids: string[]) => ({ pinned: [], recent: ids.map((id) => ({ id })), nextCursor: null, unanswered: [] })

export const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')!
export const header = () => within(docked()).getByTestId('place-menu-header')
