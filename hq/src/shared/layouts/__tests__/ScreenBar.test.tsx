// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { ScreenBar, documentTitle, fromHome } from '../ScreenBar'
import type { PlaceNav } from '../placeNavTypes'

vi.mock('wasp/client/operations', () => ({ useQuery: () => ({ data: undefined }), getProjects: 'getProjects', getPins: 'getPins' }))

describe('ScreenBar @SC-152', () => {
  it('navigates inside the app from a breadcrumb link, without reloading the page', () => {
    render(
      <MemoryRouter initialEntries={['/projects/AGX']}>
        <Routes>
          <Route path="/projects/AGX" element={<ScreenBar breadcrumbs={[{ label: 'Projects', href: '/projects' }, { label: 'Agenthix' }]} />} />
          <Route path="/projects" element={<p>Projects list</p>} />
        </Routes>
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: 'Projects' })
    // A plain anchor click is not prevented; the router's Link prevents it and navigates itself.
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    fireEvent(link, event)
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByText('Projects list')).toBeTruthy()
  })

  it('marks the last crumb as the current page', () => {
    render(<MemoryRouter><ScreenBar breadcrumbs={[{ label: 'Chat', href: '/chat' }, { label: 'Coder' }]} /></MemoryRouter>)
    expect(screen.getByText('Coder').getAttribute('aria-current')).toBe('page')
  })

  it('renders what the screen puts on its right', () => {
    render(<MemoryRouter><ScreenBar right={<button>Layout</button>} /></MemoryRouter>)
    expect(screen.getByTestId('screen-bar-right').textContent).toBe('Layout')
  })

  it('gives way on its right before the breadcrumb, down to 9rem, and the breadcrumb takes the room it has (N18)', () => {
    render(<MemoryRouter><ScreenBar breadcrumbs={[{ label: 'Chat', href: '/chat' }]} right={<button>Talk about it</button>} /></MemoryRouter>)
    const right = screen.getByTestId('screen-bar-right')
    expect(right.className).toMatch(/\bshrink-\[1000000\]/)
    expect(right.className).toMatch(/\bmin-w-0\b/)
    expect(right.className).toMatch(/\bhas-\[button\]:min-w-36\b/)
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).className).toMatch(/\bflex-auto\b/)
  })
})

describe('every other screen’s breadcrumb starts at Home', () => {
  it('puts Home first, as a link, unless it is already there; Home’s own is just Home', () => {
    expect(fromHome([{ label: 'Projects' }])).toEqual([{ label: 'Home', href: '/' }, { label: 'Projects' }])
    expect(fromHome([{ label: 'Home', href: '/' }, { label: 'Tasks' }])).toEqual([{ label: 'Home', href: '/' }, { label: 'Tasks' }])
    expect(fromHome([])).toEqual([{ label: 'Home', href: undefined }])
  })

  it('leaves Home off a breadcrumb that starts at a space, which a place’s does (N18, D2.7)', () => {
    const project: PlaceNav = { kind: 'project', id: 'p1', name: 'Agenthix', homePath: '/projects/AGX', avatarUrl: null, current: 'overview', sections: [] }
    expect(fromHome([{ label: 'Finance', href: '/spaces/finance' }, { label: 'Projects' }])[0].label).toBe('Finance')
    expect(fromHome([{ label: 'Your space', href: '/space' }, { label: 'Projects' }])[0].label).toBe('Your space')
    expect(fromHome([{ label: 'Projects', href: '/projects' }, { label: 'Agenthix', list: 'projects' }], project)[0].label).toBe('Projects')
    // Outside a place it is the Projects list's own crumb, from Home; All spaces is a list, not a space.
    expect(fromHome([{ label: 'Projects', href: '/projects' }, { label: 'Agenthix' }])[0].label).toBe('Home')
    expect(fromHome([{ label: 'Spaces', href: '/spaces' }])[0].label).toBe('Home')
    // Your space's Personal place keeps Home: its own breadcrumb is redrawn with Your space's menus.
    expect(fromHome([{ label: 'Your space', href: '/space', list: 'projects' }, { label: 'Overview' }])[0].label).toBe('Home')
  })

  it('draws Home on the Projects list', () => {
    render(<MemoryRouter><ScreenBar breadcrumbs={[{ label: 'Projects' }]} /></MemoryRouter>)
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toBe('Home/Projects')
  })
})

describe('the breadcrumb, under pressure (P19, P22)', () => {
  const nav: PlaceNav = { kind: 'project', id: 'p1', name: 'Agenthix', homePath: '/projects/AGX', avatarUrl: null, current: 'overview', sections: [] }

  it('has no show/hide toggle for a place’s menu', () => {
    render(<MemoryRouter><ScreenBar placeNav={nav} breadcrumbs={[{ label: 'Agenthix' }]} /></MemoryRouter>)
    expect(screen.queryByRole('button', { name: /menu/ })).toBeNull()
  })

  it('truncates from the middle: the first part (the space) and the page you are on keep their room, the middle gives way', () => {
    render(<MemoryRouter><ScreenBar breadcrumbs={[
      { label: 'Finance', href: '/spaces/finance' }, { label: 'Requests', href: '/spaces/finance/requests' }, { label: 'Vendor review' }, { label: 'Activity' },
    ]} /></MemoryRouter>)
    const parts = [...screen.getByRole('navigation', { name: 'Breadcrumb' }).querySelectorAll('[data-crumb]')]
    expect(parts.map((p) => [p.textContent, p.getAttribute('data-crumb')])).toEqual([
      ['Finance', 'end'], ['Requests', 'middle'], ['Vendor review', 'middle'], ['Activity', 'end'],
    ])
    expect(parts.filter((p) => p.getAttribute('data-crumb') === 'middle').every((p) => p.className.includes('shrink-[1000]'))).toBe(true)
    expect(parts.filter((p) => p.getAttribute('data-crumb') === 'end').some((p) => p.className.includes('shrink-['))).toBe(false)
  })

  it('a middle part never shrinks to nothing: it keeps room for "…", and every part names itself in full (S5)', () => {
    render(<MemoryRouter><ScreenBar breadcrumbs={[
      { label: 'Finance', href: '/spaces/finance' }, { label: 'Boards', href: '/boards' }, { label: 'Every supplier invoice' },
    ]} /></MemoryRouter>)
    const middle = screen.getByRole('navigation', { name: 'Breadcrumb' }).querySelector('[data-crumb="middle"]')!
    expect(middle.className).toContain('min-w-[2ch]')
    expect(screen.getByRole('link', { name: 'Boards' }).getAttribute('title')).toBe('Boards')
    expect(screen.getByText('Every supplier invoice').getAttribute('title')).toBe('Every supplier invoice')
  })
})

describe('the organisation’s breadcrumb (L2, M10)', () => {
  it('starts at Organisation, never Home', () => {
    expect(fromHome([{ label: 'Organisation' }])).toEqual([{ label: 'Organisation' }])
    expect(fromHome([{ label: 'Organisation', href: '/org' }, { label: 'Products' }])[0].label).toBe('Organisation')
    expect(fromHome([{ label: 'Organisation', href: '/org' }, { label: 'Library' }])).toHaveLength(2)
  })
})

describe('documentTitle @SC-660', () => {
  it('names the screen by its last two crumbs, the most specific first', () => {
    expect(documentTitle([{ label: 'Projects', href: '/projects' }, { label: 'Website Redesign' }])).toBe('Website Redesign · Projects · Agenthix')
    expect(documentTitle([{ label: 'Tasks' }, { label: 'WEB-19' }, { label: 'Session' }])).toBe('Session · WEB-19 · Agenthix')
  })

  it('names a top-level screen by its one crumb, and a screen without a breadcrumb by the product alone', () => {
    expect(documentTitle([{ label: 'Projects' }])).toBe('Projects · Agenthix')
    expect(documentTitle([])).toBe('Agenthix')
  })
})
