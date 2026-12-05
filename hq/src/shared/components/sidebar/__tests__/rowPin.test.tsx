// @vitest-environment jsdom
/**
 * A switcher row's pin (P20): pressing it keeps keyboard focus with the item, wherever its row is redrawn, and at rest
 * it takes none of the row's width.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const reads = vi.hoisted(() => ({ spaces: [] as unknown[], pins: [] as unknown[], recent: {} as Record<string, string[]>, pressed: [] as [string, unknown][] }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getSpaces: 'getSpaces', getPins: 'getPins', getPanelList: 'getPanelList', pinItem: 'pinItem', unpinItem: 'unpinItem',
  useQuery: (q: string, args?: { kind: string }) => ({ data: q === 'getSpaces' ? reads.spaces : q === 'getPins' ? reads.pins : q === 'getPanelList' ? { pinned: [], recent: (reads.recent[args!.kind] ?? []).map((id) => ({ id })), nextCursor: null, unanswered: [] } : undefined, error: null, dataUpdatedAt: 0, refetch: vi.fn() }),
  useAction: (a: string) => async (args: unknown) => { reads.pressed.push([a, args]) },
}))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))

import { ProjectGroups } from '../ProjectGroups'
import { SpaceSwitcherList } from '../SpaceSwitcher'
import type { ProjectChoice } from '../projectChoices'

const p = (id: string, name: string): ProjectChoice => ({ id, key: id.toUpperCase(), name, isMember: true } as ProjectChoice)
const projects = [p('web', 'Website'), p('agx', 'Agenthix'), p('ops', 'Operations')]
const projectPin = (itemId: string) => ({ id: `pin-${itemId}`, kind: 'PROJECT', itemId })
const spacePin = (itemId: string) => ({ id: `pin-${itemId}`, kind: 'SPACE', itemId })
const spaces = [
  { id: 'own', key: 'person-u1', name: 'Dana', kind: 'PERSON', myRole: null },
  { id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', myRole: null },
  { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', myRole: null },
]

function Groups({ search = '', of = projects }: { search?: string; of?: ProjectChoice[] }) {
  return (
    <MemoryRouter>
      <ProjectGroups projects={of} pins={reads.pins as never} search={search} currentId={null} hrefOf={(x) => `/projects/${x.key}`} />
    </MemoryRouter>
  )
}
const Spaces = () => <MemoryRouter><SpaceSwitcherList currentId={null} onChoose={vi.fn()} /></MemoryRouter>

/** Focuses the pin and presses it, as the keyboard does; then the pins come back changed and the list is redrawn. */
async function press(name: string, pinsAfter: unknown[], redraw: () => void) {
  const pin = screen.getByRole('button', { name })
  act(() => pin.focus())
  fireEvent.click(pin)
  await waitFor(() => expect(reads.pressed.length).toBe(1))
  reads.pins = pinsAfter
  redraw()
}
const focused = () => document.activeElement as HTMLElement | null
const regionOf = (el: Element | null) => el?.closest('section')?.getAttribute('aria-label')

beforeEach(() => {
  reads.spaces = spaces
  reads.pins = []
  reads.pressed = []
  reads.recent = {}
})
afterEach(cleanup)

describe('pressing a row’s pin keeps focus with the item (P20) @SC-2363', () => {
  it('a project pinned from Recent: focus goes to its pin, now under Pinned', async () => {
    reads.recent.PROJECT = ['web', 'agx']
    const { rerender } = render(<Groups />)
    await press('Pin Agenthix', [projectPin('agx')], () => rerender(<Groups />))
    await waitFor(() => expect(focused()?.getAttribute('aria-label')).toBe('Unpin Agenthix'))
    expect(regionOf(focused())).toBe('Pinned')
  })

  it('a project unpinned back to Recent: focus goes to its pin there', async () => {
    reads.recent.PROJECT = ['web', 'agx']
    reads.pins = [projectPin('agx')]
    const { rerender } = render(<Groups />)
    await press('Unpin Agenthix', [], () => rerender(<Groups />))
    await waitFor(() => expect(focused()?.getAttribute('aria-label')).toBe('Pin Agenthix'))
    expect(regionOf(focused())).toBe('Recent')
  })

  it('a project unpinned that leaves the list: focus goes to the row now in its place', async () => {
    reads.recent.PROJECT = ['web']
    reads.pins = [projectPin('agx'), projectPin('ops')]
    const { rerender } = render(<Groups />)
    // Pinned: Agenthix, Operations; Recent: Website. Agenthix leaves; Operations takes its place.
    await press('Unpin Agenthix', [projectPin('ops')], () => rerender(<Groups />))
    await waitFor(() => expect(focused()?.textContent).toBe('Operations'))
    expect(focused()?.tagName).toBe('A')
  })

  it('the last row unpinned and gone, with nothing left: focus goes to the list', async () => {
    // A project the viewer is not in: unpinned and never opened, it is listed nowhere.
    const notIn = [{ ...p('agx', 'Agenthix'), isMember: false }]
    reads.pins = [projectPin('agx')]
    const { rerender } = render(<Groups of={notIn} />)
    await press('Unpin Agenthix', [], () => rerender(<Groups of={notIn} />))
    await waitFor(() => expect(focused()?.getAttribute('data-testid')).toBe('row-list'))
  })

  it('in search results the pin stays where it is, and keeps focus', async () => {
    const { rerender } = render(<Groups search="a" />)
    await press('Pin Agenthix', [projectPin('agx')], () => rerender(<Groups search="a" />))
    await waitFor(() => expect(focused()?.getAttribute('aria-label')).toBe('Unpin Agenthix'))
  })

  it('a space pinned from Recent: focus goes to its pin, now under Pinned', async () => {
    reads.recent.SPACE = ['lead', 'fin']
    const { rerender } = render(<Spaces />)
    await press('Pin Finance', [spacePin('fin')], () => rerender(<Spaces />))
    await waitFor(() => expect(focused()?.getAttribute('aria-label')).toBe('Unpin Finance'))
    expect(regionOf(focused())).toBe('Pinned')
  })

  it('a space unpinned back to Recent: focus goes to its pin there', async () => {
    reads.recent.SPACE = ['lead', 'fin']
    reads.pins = [spacePin('fin')]
    const { rerender } = render(<Spaces />)
    await press('Unpin Finance', [], () => rerender(<Spaces />))
    await waitFor(() => expect(focused()?.getAttribute('aria-label')).toBe('Pin Finance'))
    expect(regionOf(focused())).toBe('Recent')
  })

  it('never takes focus back once the person has moved it elsewhere', async () => {
    reads.recent.PROJECT = ['web', 'agx']
    const { rerender } = render(<><Groups /><input aria-label="elsewhere" /></>)
    const pin = screen.getByRole('button', { name: 'Pin Agenthix' })
    act(() => pin.focus())
    fireEvent.click(pin)
    await waitFor(() => expect(reads.pressed.length).toBe(1))
    act(() => screen.getByRole('textbox', { name: 'elsewhere' }).focus())
    reads.pins = [projectPin('agx')]
    rerender(<><Groups /><input aria-label="elsewhere" /></>)
    await new Promise((r) => setTimeout(r, 20))
    expect(focused()?.getAttribute('aria-label')).toBe('elsewhere')
  })
})

describe('a hidden row pin takes none of the row’s width (P20; a narrow row carries only its name) @SC-2363', () => {
  /** The row's own box, its name's link and the holder of its pin. */
  const partsOf = (name: string) => {
    const link = screen.getByRole('link', { name })
    const row = link.parentElement as HTMLElement
    return { row, link, holder: row.querySelector('[data-row-pin]') as HTMLElement | null }
  }
  const restWidthClasses = (el: HTMLElement) => el.className.split(/\s+/).filter((c) => /^(pr|pe|px)-/.test(c))

  const checkRow = (name: string, restPad: string, hoverPad: string) => {
    const { row, link, holder } = partsOf(name)
    // The pin is laid over the row's right edge, out of its flow: at rest the name has the row's full width.
    expect(row.className.split(/\s+/)).toContain('relative')
    expect(restWidthClasses(row)).toEqual([])
    expect(holder?.className.split(/\s+/)).toContain('absolute')
    expect(restWidthClasses(link)).toEqual([restPad])
    // On hover or focus the name gives way to the pin, in the row's own height.
    expect(link.className).toContain(`group-hover:${hoverPad}`)
    expect(link.className).toContain(`group-focus-within:${hoverPad}`)
    // Still opacity 0 at rest and reachable by Tab: a button in the row's order, never hidden from it.
    const pin = holder!.querySelector('button')!
    expect(pin.className).toContain('opacity-0')
    expect(pin.tabIndex).toBe(0)
    expect(row.lastElementChild).toBe(holder)
  }

  it('a switcher’s project rows', () => {
    reads.recent.PROJECT = ['web']
    render(<Groups />)
    checkRow('Website', 'px-3', 'pr-10')
  })

  it('the Projects panel’s rows, inset as the panel’s', () => {
    reads.recent.PROJECT = ['web']
    render(<MemoryRouter><ProjectGroups projects={projects} pins={[]} search="" currentId={null} hrefOf={(x) => `/projects/${x.key}`} inPanel /></MemoryRouter>)
    checkRow('Website', 'px-2', 'pr-9')
  })

  it('a space switcher’s rows', () => {
    reads.recent.SPACE = ['lead']
    render(<Spaces />)
    checkRow('Leadership', 'px-3', 'pr-10')
  })

  it('a row with no pin keeps its name the full width on hover too', () => {
    render(<MemoryRouter><ProjectGroups projects={projects} pins={[]} search="" currentId={null} hrefOf={(x) => `/projects/${x.key}`} noPins /></MemoryRouter>)
    const { link, holder } = partsOf('Website')
    expect(holder).toBeNull()
    expect(link.className).not.toContain('group-hover:pr-')
  })
})
