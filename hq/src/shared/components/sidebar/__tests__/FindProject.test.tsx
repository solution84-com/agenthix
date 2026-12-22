// @vitest-environment jsdom
/** Find a project does not say "No project matches." for projects that could not be read. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

const reads = vi.hoisted(() => ({ projects: {} as { data?: unknown; error?: Error | null }, pins: [] as unknown[], recent: [] as string[], recentError: null as Error | null, pressed: [] as [string, unknown][] }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (name: string) => name === 'getProjects'
    ? { data: reads.projects.data, error: reads.projects.error ?? null, refetch: vi.fn() }
    : name === 'getPins' ? { data: reads.pins, error: null, refetch: vi.fn() }
    : name === 'getPanelList' ? { data: reads.recentError ? undefined : { pinned: [], recent: reads.recent.map((id) => ({ id })), nextCursor: null, unanswered: [] }, error: reads.recentError, refetch: vi.fn() }
    : { data: [], error: null, refetch: vi.fn() },
  useAction: (a: string) => async (args: unknown) => { reads.pressed.push([a, args]) },
  getProjects: 'getProjects', getPins: 'getPins', getPanelList: 'getPanelList', getProjectSpaces: 'getProjectSpaces', pinItem: 'pinItem', unpinItem: 'unpinItem',
}))

import { FindProjectList } from '../FindProject'

const show = () => render(<MemoryRouter><FindProjectList nav={{ kind: 'home', current: 'home' } as never} onChoose={vi.fn()} /></MemoryRouter>)

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}
const p = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, key: id.toUpperCase(), name, isMember: true, ...extra })

beforeEach(() => {
  reads.pins = []
  reads.pressed = []
  reads.recent = []
  reads.recentError = null
})
afterEach(cleanup)

describe('FindProjectList @SC-1929', () => {
  it('says the projects could not be read, with Try again, not that none matches', () => {
    reads.projects = { error: new Error('x') }
    show()
    expect(screen.queryByText('No project matches.')).toBeNull()
    expect(screen.getByText('Your projects could not be read.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('says Loading… while the projects are not there yet', () => {
    reads.projects = {}
    show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    expect(screen.queryByText('No project matches.')).toBeNull()
  })

  it('says where projects show once they are read and none is pinned, opened or yours', () => {
    reads.projects = { data: [] }
    show()
    expect(screen.getByText('Projects you pin or open show here.')).toBeTruthy()
  })

  it('says Recent could not be read, with Try again, over the projects they are in that are not pinned', () => {
    reads.projects = { data: [p('web', 'Website'), p('agx', 'Agenthix'), p('ops', 'Operations')] }
    reads.pins = [{ id: 'x', kind: 'PROJECT', itemId: 'web' }]
    reads.recentError = new TypeError('Failed to fetch')
    show()
    expect(within(screen.getByRole('region', { name: 'Recent' })).getByRole('status').textContent).toBe('Recent could not be read. Try again')
    expect(within(screen.getByRole('region', { name: 'Your projects' })).getAllByRole('link').map((a) => a.textContent?.replace(/^.*(?=Agenthix|Operations)/, ''))).toEqual(['Agenthix', 'Operations'])
    expect(screen.queryByText('Projects you pin or open show here.')).toBeNull()
  })
})

describe('a project row’s pin (owner’s decision, 5 Dec) @SC-2363', () => {
  const showRows = (noPins = false) => {
    reads.projects = { data: [p('web', 'Website'), p('agx', 'Agenthix'), p('me', 'Personal', { personalSpace: true })] }
    reads.pins = [{ id: 'x', kind: 'PROJECT', itemId: 'web' }]
    reads.recent = ['agx']
    return render(<MemoryRouter initialEntries={['/home']}><FindProjectList nav={{ kind: 'home', current: 'home' } as never} onChoose={vi.fn()} noPins={noPins} /><Where /></MemoryRouter>)
  }

  it('shows nothing at rest, pinned or not: on hover or focus, the pin in the state pressing it changes', () => {
    showRows()
    for (const name of ['Unpin Website', 'Pin Agenthix']) {
      const pin = screen.getByRole('button', { name })
      expect(pin.className).toContain('opacity-0')
      expect(pin.className).toContain('group-hover:opacity-100')
      expect(pin.className).toContain('group-focus-within:opacity-100')
    }
  })

  it('pressing it pins the project without opening it', async () => {
    showRows()
    fireEvent.click(screen.getByRole('button', { name: 'Pin Agenthix' }))
    await waitFor(() => expect(reads.pressed).toEqual([['pinItem', { kind: 'PROJECT', itemId: 'agx' }]]))
    expect(screen.getByTestId('where').textContent).toBe('/home')
  })

  it('search results have it too', () => {
    reads.projects = { data: [p('web', 'Website'), p('agx', 'Agenthix'), ...Array.from({ length: 6 }, (_, i) => p(`x${i}`, `Extra ${i}`))] }
    reads.pins = [{ id: 'x', kind: 'PROJECT', itemId: 'web' }]
    render(<MemoryRouter initialEntries={['/home']}><FindProjectList nav={{ kind: 'home', current: 'home' } as never} onChoose={vi.fn()} /></MemoryRouter>)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a project' }), { target: { value: 'e' } })
    expect(screen.getByRole('button', { name: 'Pin Agenthix' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unpin Website' })).toBeTruthy()
  })

  it('a phone shows none on any row', () => {
    showRows(true)
    expect(screen.getByRole('link', { name: 'Agenthix' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^(Pin|Unpin) / })).toBeNull()
  })
})

describe('Find a project searches from eight projects, as the space switcher', () => {
  const many = (n: number, extra: Record<string, unknown>[] = []) => ({ data: [...Array.from({ length: n }, (_, i) => p(`p${i}`, `Project ${i}`)), ...extra] })

  it('seven projects: no search field, but Pinned, Recent and the way to all projects', () => {
    reads.projects = many(7)
    show()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.getByRole('link', { name: 'All projects →' })).toBeTruthy()
  })

  it('eight projects: the search field is there and finds one', () => {
    reads.projects = many(8)
    show()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a project' }), { target: { value: 'Project 3' } })
    expect(screen.getByRole('link', { name: /Project 3/ })).toBeTruthy()
  })

  it('your space’s own project is not counted: seven others and Personal show no search', () => {
    reads.projects = many(7, [p('me', 'Personal', { personalSpace: true })])
    show()
    expect(screen.queryByRole('searchbox')).toBeNull()
  })
})
