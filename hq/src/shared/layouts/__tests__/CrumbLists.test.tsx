// @vitest-environment jsdom
/** Inside a place, the breadcrumb is plain, from the project's space; only the project's name ▾ opens Find a project. */
import React from 'react'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

/** The project ids HQ lists as opened, newest first (`getPanelList`). */
const opened = vi.hoisted(() => [] as string[])

vi.mock('wasp/client/operations', () => ({
  useAction: () => vi.fn(), pinItem: 'pinItem', unpinItem: 'unpinItem',
  getProjects: 'getProjects',
  getPins: 'getPins',
  getPanelList: 'getPanelList',
  getProjectSpaces: 'getProjectSpaces',
  useQuery: (q: string) => ({
    data: q === 'getProjects'
      ? [
          { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true, personalOwnerId: null },
          { id: 'p2', key: 'WEB', name: 'Website relaunch', isMember: true, personalOwnerId: null },
          { id: 'p3', key: 'CUS', name: 'Customer research', isMember: true, personalOwnerId: null },
          { id: 'p4', key: 'OUT', name: 'Not mine', isMember: false, personalOwnerId: null },
          { id: 'p5', key: 'ME', name: 'Personal', isMember: true, personalOwnerId: 'u1', personalSpace: true },
        ]
      : q === 'getProjectSpaces' ? undefined
      : q === 'getPanelList' ? { pinned: [], recent: opened.map((id) => ({ id })), nextCursor: null, unanswered: [] }
      : [{ id: 'x2', kind: 'PROJECT', itemId: 'p2' }, { id: 'x1', kind: 'BOARD', itemId: 'b1' }],
  }),
}))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))
vi.mock('../useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))

import { ScreenBar } from '../ScreenBar'
import { drillCrumbs } from '../../../places/placeNav'
import type { PlaceNav } from '../placeNavTypes'

const nav: PlaceNav = {
  kind: 'project', id: 'p1', name: 'Agenthix', homePath: '/projects/AGX', avatarUrl: null, current: 'boards',
  sections: [
    { id: 'overview', label: 'Overview', href: '/projects/AGX', group: null },
    { id: 'tasks', label: 'Tasks', count: '1 needs you', tone: 'needs', href: '/projects/AGX?tool=tasks', group: 'Work' },
    { id: 'boards', label: 'Boards', count: '3', href: '/projects/AGX?tool=boards', group: 'Work' },
  ],
}

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

function renderBar(given: PlaceNav = nav) {
  render(
    <MemoryRouter initialEntries={['/projects/AGX?tool=boards']}>
      <ScreenBar breadcrumbs={drillCrumbs([{ label: 'Projects', href: '/projects' }, { label: given.name }], given)} placeNav={given} />
      <Where />
    </MemoryRouter>,
  )
}

const bar = () => within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
const finder = () => screen.queryByRole('dialog', { name: 'Find a project' })

beforeEach(() => { opened.length = 0 })

describe('the breadcrumb inside a place @SC-1044', () => {
  it('reads its space (Projects until the space is read) / the project ▾ / the section, with no Home before it (N18)', () => {
    renderBar()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toBe('Projects/Agenthix/Boards')
    expect(bar().queryByRole('link', { name: 'Home' })).toBeNull()
    expect(bar().getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('/projects')
    expect(bar().getByText('Boards').getAttribute('aria-current')).toBe('page')
    expect(bar().getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Agenthix, find a project'])
  })

  it('the project’s name opens Find a project: Pinned, then Recent, and switching keeps the section', () => {
    opened.push('p1', 'p3')
    renderBar()
    fireEvent.click(bar().getByRole('button', { name: 'Agenthix, find a project' }))
    const links = within(finder()!).getAllByRole('link')
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Website relaunch', '/projects/WEB?tool=boards'],
      ['Agenthix', '/projects/AGX?tool=boards'],
      ['Customer research', '/projects/CUS?tool=boards'],
      ['All projects →', '/projects'],
    ])
    fireEvent.click(links[0])
    expect(screen.getByTestId('where').textContent).toBe('/projects/WEB?tool=boards')
    expect(finder()).toBeNull()
  })

  it('closes on Esc, and focus returns to the name', () => {
    renderBar()
    fireEvent.click(bar().getByRole('button', { name: 'Agenthix, find a project' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(finder()).toBeNull()
    expect(document.activeElement).toBe(bar().getByRole('button', { name: 'Agenthix, find a project' }))
  })

  it('cuts the project’s name before the space and the section, and keeps its ▾ inside its own box', () => {
    renderBar()
    const project = screen.getByTestId('crumb-project')
    // Its weight leaves the space and the section no share of the cut: at 100 to their 1 the space still lost a
    // fraction of a pixel, which is enough for "…" (design review 2, S2). Once it is at its least, they shrink too.
    expect(project.className).toMatch(/\bshrink-\[1000000\]/)
    expect(project.className).toContain('min-w-[calc(3ch+14px)]')
    for (const part of [bar().getByRole('link', { name: 'Projects' }), bar().getByText('Boards')]) {
      expect(part.className).toMatch(/\btruncate\b/)
      expect(part.className).not.toMatch(/\bshrink-/)
    }
    // Every box from the crumb down to the button shrinks with it, so the ▾ is never left outside, over the "/".
    const button = bar().getByRole('button', { name: 'Agenthix, find a project' })
    for (let el: HTMLElement | null = button; el && el !== project; el = el.parentElement) {
      expect(el.className).toMatch(/\bflex\b/)
      expect(el.className).toMatch(/\bmin-w-0\b/)
    }
  })

  it('an agent’s name is a link, not Find a project', () => {
    renderBar({ ...nav, kind: 'agent', id: 'a1', name: 'Kernel', homePath: '/agents/kernel' })
    expect(bar().getByRole('link', { name: 'Kernel' }).getAttribute('href')).toBe('/agents/kernel')
    expect(bar().queryByRole('button')).toBeNull()
  })
})
