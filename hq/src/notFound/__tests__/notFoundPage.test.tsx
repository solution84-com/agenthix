// @vitest-environment jsdom
/** Any address the app has no page for, signed in and signed out (#220). */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import type { Breadcrumb } from '../../shared/layouts/ScreenBar'
import { rememberReturnPath, takeReturnPath } from '../../shared/returnAfterSignIn'

const auth = vi.hoisted(() => ({ value: { data: null as unknown, isLoading: false } }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => auth.value }))
vi.mock('../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ breadcrumbs, children }: { breadcrumbs: Breadcrumb[]; children: ReactNode }) => <div data-testid="frame"><nav>{breadcrumbs.map(b => b.label).join(' › ')}</nav>{children}</div>,
}))

import { NotFoundPage } from '../NotFoundPage'

function Start() {
  const navigate = useNavigate()
  return <button onClick={() => navigate('/no/such/page')}>go</button>
}
const open = (at: string) => render(
  <MemoryRouter initialEntries={[at]}>
    <Routes>
      <Route path="/" element={<p>Home</p>} />
      <Route path="/start" element={<Start />} />
      <Route path="/login" element={<p>The sign-in page</p>} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  </MemoryRouter>,
)

afterEach(() => { cleanup(); auth.value = { data: null, isLoading: false }; window.sessionStorage.clear() })

describe('an address with no page @SC-1937', () => {
  it('signed in: says so inside the usual frame, and goes Home or back', () => {
    auth.value = { data: { id: 'u1' }, isLoading: false }
    window.history.pushState({}, '', '/before')
    open('/start')
    fireEvent.click(screen.getByRole('button', { name: 'go' }))
    expect(screen.getByTestId('frame').querySelector('nav')?.textContent).toBe('Not found')
    expect(screen.getByRole('heading', { name: 'There is no page here' })).toBeTruthy()
    expect(screen.getByText('The address may be old or mistyped.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.getByRole('button', { name: 'go' })).toBeTruthy()
    cleanup()
    open('/no/such/page')
    fireEvent.click(screen.getByRole('link', { name: 'Go to Home' }))
    expect(screen.getByText('Home')).toBeTruthy()
  })

  it('signed out: says the same with no frame and the way to sign in, which does not come back here', () => {
    rememberReturnPath('/no/such/page', window.sessionStorage)
    open('/no/such/page')
    expect(screen.queryByTestId('frame')).toBeNull()
    expect(screen.getByRole('heading', { name: 'There is no page here' })).toBeTruthy()
    expect(screen.getByText('The address may be old or mistyped.')).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Sign in' }))
    expect(screen.getByText('The sign-in page')).toBeTruthy()
    expect(takeReturnPath(window.sessionStorage)).toBeNull()
  })

  it('says nothing until it knows whether the person is signed in', () => {
    auth.value = { data: undefined, isLoading: true }
    open('/no/such/page')
    expect(screen.queryByRole('heading')).toBeNull()
  })
})
