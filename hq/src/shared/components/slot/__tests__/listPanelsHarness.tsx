/**
 * What the list panels' tests share (listPanels.test.tsx, listPanelStates.test.tsx): jsdom's missing
 * IntersectionObserver, the rail drawn at an address, reading the docked panel, and a list's pages. Each test file
 * mocks the shell's pieces itself.
 */
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { AppSidebar } from '../../AppSidebar'

/** The browser's IntersectionObserver, which jsdom lacks: `scrollToEnd` brings every watched end of a list into view. */
export const watched = new Set<(entries: { isIntersecting: boolean }[]) => void>()
export class FakeObserver {
  constructor(private cb: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() { watched.add(this.cb) }
  disconnect() { watched.delete(this.cb) }
}
export const scrollToEnd = async () => { await act(async () => { for (const cb of [...watched]) cb([{ isIntersecting: true }]) }) }
export const settle = () => act(async () => { await Promise.resolve() })

export function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname}{search}</output>
}
export const ui = (at: string) => <MemoryRouter initialEntries={[at]}><AppSidebar placeNav={null} wide /><Where /></MemoryRouter>
export const renderAt = (at: string) => render(ui(at))

export const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')!
export const inPanel = () => within(docked())
export const foot = () => within(inPanel().getByTestId('panel-foot'))
export const headings = () => inPanel().queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)
export const rowNames = (group: string) => within(inPanel().getByRole('region', { name: group })).getAllByRole('link').map((a) => a.title)

export const TODAY = new Date().toISOString()
export const LONG_AGO = '2020-01-01T12:00:00.000Z'
export const item = (id: string, name: string, openedAt: string | null = TODAY, projectName = 'Agenthix product', projectKey = 'AGX') =>
  ({ id, name, href: `/projects/${projectKey}?tool=boards&board=${id}`, projectKey, projectName, openedAt })
export const page = (recent: ReturnType<typeof item>[], pinned: ReturnType<typeof item>[] = [], nextCursor: string | null = null) =>
  ({ pinned, recent, nextCursor, unanswered: [] })
export const nothing = page([])
