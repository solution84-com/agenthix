/**
 * What the panel slot's tests beside the rail share (panelSlot.test.tsx, panelSlotPress.test.tsx): the rail drawn at an
 * address, and reading its panels. Each test file mocks the shell's pieces itself.
 */
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { vi } from 'vitest'
import { AppSidebar } from '../../AppSidebar'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { DOCKED_KEY } from '../slotState'

export function Where() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // A navigation made with no press on the page, as the browser's Back is.
  return <><output data-testid="where">{pathname}</output><button type="button" data-testid="go-home" onClick={() => navigate('/')} /></>
}

export function renderSlot({ at = '/', nav = null, wide = true }: { at?: string; nav?: PlaceNav | null; wide?: boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <AppSidebar placeNav={nav} wide={wide} />
      <Where />
    </MemoryRouter>,
  )
}

export const rail = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name })
export const panels = () => screen.queryAllByTestId('place-menu')
export const panel = (mode: 'docked' | 'floating') => panels().find((p) => p.getAttribute('data-mode') === mode) ?? null
export const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
export const floating = () => localStorage.setItem(DOCKED_KEY, '0')
