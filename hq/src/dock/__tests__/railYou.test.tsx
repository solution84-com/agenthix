// @vitest-environment jsdom
/** Manage on the right rail (polish round 2, R2.1): lit inside Manage organisation, and pressed then, back where the person came from. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'

vi.mock('../../shared/components/sidebar/useSignedInPerson', () => ({ useSignedInPerson: () => ({ username: 'sam', isAdmin: true }) }))
vi.mock('../../shared/components/sidebar/YouMenu', () => ({ YouMenu: () => null }))

import { RailYou } from '../RailYou'
import { useRememberOutsideManage } from '../../admin/manageReturn'

function Shell() {
  useRememberOutsideManage()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <RailYou />
      <output data-testid="where">{pathname + search}</output>
      <button onClick={() => navigate('/admin/people')}>a link into Manage</button>
    </>
  )
}

const renderAt = (at: string) => render(<MemoryRouter initialEntries={[at]}><Routes><Route path="*" element={<Shell />} /></Routes></MemoryRouter>)
const manage = () => screen.getByRole('link', { name: /^Manage/ })
const where = () => screen.getByTestId('where').textContent

beforeEach(() => sessionStorage.clear())
afterEach(cleanup)

describe('Manage on the right rail @SC-2536 @SC-2537', () => {
  it('goes to Manage organisation, lit there; pressed while lit, back to the page the person came from', () => {
    renderAt('/projects/AGX?tool=tasks')
    expect(manage().getAttribute('href')).toBe('/admin')
    expect(manage().getAttribute('aria-current')).toBeNull()
    fireEvent.click(manage())
    expect(where()).toBe('/admin')
    fireEvent.click(screen.getByText('a link into Manage'))
    expect(manage().getAttribute('aria-current')).toBe('page')
    fireEvent.click(manage())
    expect(where()).toBe('/projects/AGX?tool=tasks')
  })

  it('opened straight at /admin, lit Manage goes Home', () => {
    renderAt('/admin/teams')
    expect(manage().getAttribute('href')).toBe('/')
  })
})
