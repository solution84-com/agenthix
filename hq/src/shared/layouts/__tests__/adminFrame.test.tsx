// @vitest-environment jsdom
/** Manage organisation is inside the shell (polish round 2, R2.1): the main navigation, the dock and the glances stay; its page is behind the role check. */
import React from 'react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../components/AppSidebar', () => ({ AppSidebar: () => <nav data-testid="main-nav" /> }))
vi.mock('../../../admin/components/AdminGate', () => ({ AdminGate: ({ children }: { children: React.ReactNode }) => <div data-testid="gate">{children}</div> }))
vi.mock('../MobileHeader', () => ({ MobileHeader: () => null }))
vi.mock('../ScreenBar', async (importOriginal) => ({ ...(await importOriginal<object>()), ScreenBar: () => null }))
vi.mock('../ShellPanelHost', () => ({ ShellPanelHost: () => null }))
vi.mock('../ShellNotices', () => ({ ShellNotices: () => null }))
vi.mock('../VoiceBar', () => ({ VoiceBar: () => null }))

import { ShellFrame } from '../ShellFrame'
import { NavDrawerProvider } from '../../context/NavDrawerContext'

const show = (at: string, framed: boolean) => render(
  <MemoryRouter initialEntries={[at]}>
    <NavDrawerProvider>
      <ShellFrame framed={framed} breadcrumbs={[]} dock={<aside data-testid="dock" />}><p>the page</p></ShellFrame>
    </NavDrawerProvider>
  </MemoryRouter>,
)
afterEach(cleanup)

describe('Manage organisation in the shell @SC-1189 @SC-2537', () => {
  it('keeps the main navigation and the dock, the page behind the role check', () => {
    show('/admin/people', true)
    expect(screen.getByTestId('main-nav')).toBeTruthy()
    expect(screen.getByTestId('gate').textContent).toBe('the page')
    expect(screen.getByTestId('dock').parentElement?.className).not.toBe('hidden')
  })

  it('is drawn even before a page has published its parts', () => {
    show('/admin', false)
    expect(screen.getByTestId('main-nav')).toBeTruthy()
    expect(screen.getByTestId('gate')).toBeTruthy()
  })

  it('leaves every other address without the role check', () => {
    show('/org', true)
    expect(screen.getByTestId('main-nav')).toBeTruthy()
    expect(screen.queryByTestId('gate')).toBeNull()
  })
})
