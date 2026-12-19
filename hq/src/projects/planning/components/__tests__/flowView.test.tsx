// @vitest-environment jsdom
/** The roadmap as a flow (roadmap.md RD8): what a press lights and opens, what is elsewhere or out of sight, and the zoom. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { away, card, section, unopened, without } from '../../__tests__/roadmapFixtures'
import type { CardFlow } from '../../flow'
import type { RoadmapSection } from '../../roadmapTypes'
import { ZoomTools } from '../roadmap/FlowSections'
import { MilestonePart, NoMilestonePart } from '../roadmap/RoadmapParts'
import { fitting, flowWidth, zoomed } from '../roadmap/flowGeometry'

const link = { waits: { key: 'BAKE-1', title: 'One' }, on: { key: 'BAKE-2', title: 'Other' } }
const waits = (cards: string[] = [], unseen = 0): CardFlow => ({ cards: cards.map(id => ({ id, links: [link], count: 1 })), unseen, elsewhere: [], holdsUp: [], holdsUpUnseen: 0 })
const plan = section(1, { cards: [
  card(1, { flow: { ...waits([], 2), elsewhere: [away(9, { id: 'x', title: 'New round', status: 'In progress', atRisk: 'Due late', progress: { done: 1, total: 4 } })] } }),
  card(2, { flow: waits(['t1']) }), card(4, { flow: waits(['t1']) }), card(3, { flow: waits() }),
] })
const how = { mode: 'flow' as const, zoom: 1, moves: { moving: new Set<string>(), move: vi.fn(), makeOperational: vi.fn(), cardOf: () => undefined }, fresh: [] }
function Where() { return <output data-testid="where">{useLocation().pathname}</output> }
const show = (s: RoadmapSection = plan) => render(<MemoryRouter initialEntries={['/roadmap']}><MilestonePart section={s} saysProject={false} how={how} /><Where /></MemoryRouter>)
const node = (title: string | RegExp) => screen.getByRole('button', { name: title })
const finish = () => screen.getByRole('button', { name: 'Milestone 1: open the milestone' })
const faded = () => screen.getAllByTestId('flow-card').filter(n => n.className.includes('opacity-25')).map(n => n.dataset.title)
const where = () => screen.getByTestId('where').textContent
afterEach(cleanup)

describe('pressing a card @SC-2437', () => {
  it('lights what it waits for and what waits for it; again, opens it', () => {
    show()
    fireEvent.click(node(/Task 2/))
    expect(node(/Task 2/).getAttribute('aria-pressed')).toBe('true')
    expect(faded()).toEqual(['Task 4', 'Task 3'])
    expect(where()).toBe('/roadmap')
    fireEvent.click(node(/Task 2/))
    expect(where()).toBe('/tasks/BAKE-2')
  })
  it('is let go by Escape, and by a press beside the cards', () => {
    show()
    fireEvent.click(node(/Task 2/))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(faded()).toEqual([])
    fireEvent.click(node(/Task 2/))
    fireEvent.click(screen.getByRole('list', { name: /^What waits for what/ }).parentElement!.parentElement!)
    expect(faded()).toEqual([])
  })
  it('opens the milestone at once, from its finish line or its name, at an address of its own where the person can’t see its project', () => {
    show()
    fireEvent.click(finish())
    expect(where()).toBe('/milestones/BAKE-101')
    cleanup()
    show(unopened(1, { cards: [card(1), card(2, { flow: waits(['t1']) })] }))
    fireEvent.click(within(finish()).getByTestId('finish-line'))
    expect(where()).toBe(`/milestones/${'a1'.padEnd(32, '0')}`)
  })
})

describe('the finish line @SC-2489', () => {
  it('is one button with the milestone’s name, whole to a pointer, and what leads to it to a screen reader; lit with any card that does', () => {
    const name = 'Open the second shop on the High Street before the summer holidays begin'
    show(section(1, { milestone: { name }, cards: [card(1, { flow: waits() }), card(2, { flow: waits(['t1']) })] }))
    const line = screen.getByTestId('flow-finish')
    expect([line.title, line.textContent, line.getAttribute('aria-label')]).toEqual([name, name, `${name}: open the milestone`])
    expect(document.getElementById(line.getAttribute('aria-describedby')!)!.textContent).toBe('Waits for Task 2.')
    fireEvent.click(node(/Task 1/))
    expect(line.className).not.toContain('opacity-25')
    expect(where()).toBe('/roadmap')
  })
  it('is not there under No milestone', () => {
    render(<MemoryRouter><NoMilestonePart href="/milestones/none" none={without([card(1, { flow: waits() })])} titled={false} how={how} /></MemoryRouter>)
    expect(screen.queryByTestId('flow-finish')).toBeNull()
  })
})

describe('what it waits for elsewhere @SC-2437 @SC-2482', () => {
  const dashed = () => screen.getAllByTestId('flow-card').filter(n => n.className.includes('border-dashed')).map(n => n.dataset.title)
  const about = (title: string | RegExp) => document.getElementById(node(title).getAttribute('aria-describedby')!)!.textContent
  it('is a card like any other with a dashed edge, which says where it is from only to a pointer and a screen reader', () => {
    show()
    const round = node(/New round/)
    for (const said of ['Epic', 'VANS-9', 'At risk', 'In progress', '1 of 4']) expect(round.textContent).toContain(said)
    expect(round.textContent).not.toContain('Vans ready')
    expect(round.title).toBe('From another milestone: Vans ready')
    expect(within(round).getByText('New round').title).toBe('New round\nFrom another milestone: Vans ready')
    expect(about(/New round/)).toBe('From another milestone: Vans ready. Waits for nothing.')
    expect(dashed()).toEqual(['New round'])
    expect(screen.getAllByTestId('flow-line').filter(l => l.getAttribute('stroke-dasharray'))).toHaveLength(1)
  })
  it('has a solid edge where it is on this milestone: a task in no epic as itself, and one the filters hide faint, saying so', () => {
    show(section(1, { cards: [card(1, { flow: { ...waits(), elsewhere: [
      away(5, { title: 'Order flour', type: { name: 'Task', kind: 'TASK' }, where: 'here', milestone: 'Milestone 1' }), away(6, { title: 'Wire the oven', where: 'hidden', milestone: 'Milestone 1' }), away(7, { title: 'Some day', where: 'none', milestone: null }),
    ] } })] }))
    expect(dashed()).toEqual(['Some day'])
    expect(node(/Some day/).title).toBe('On no milestone')
    expect(node(/Wire the oven/).textContent).toContain('Hidden by the filters')
    expect(node(/Wire the oven/).className).toContain('opacity-60')
    for (const title of [/Order flour/, /Wire the oven/]) expect(about(title)).toBe('Waits for nothing.')
    expect(node(/Order flour/).textContent).not.toContain('Hidden')
  })
  it('is a number with no edge where it is out of sight, which opens nothing', () => {
    show()
    const unseen = node("2 in projects you can't see")
    expect(unseen.className).toContain('border-transparent')
    fireEvent.click(unseen)
    fireEvent.click(unseen)
    expect(where()).toBe('/roadmap')
  })
  it('is said to who can’t see the lines', () => {
    show()
    expect(about(/Task 1/)).toBe("Waits for New round, 2 in projects you can't see.")
  })
})

describe('what has no links @SC-2484 @SC-2485', () => {
  const epics = (n: number, from = 10) => Array.from({ length: n }, (_, i) => card(from + i, { flow: waits(), ...(i === n - 1 ? { state: 'DONE' as const, status: 'Done' } : {}) }))
  const chained = [card(1, { flow: waits() }), card(2, { flow: waits(['t1']) })]
  const group = (name: string) => within(screen.getByRole('region', { name: new RegExp(`^${name}, `) }))
  const shown = () => screen.queryAllByTestId('flow-card').map(n => n.dataset.title)

  it('is in groups by what it is, each saying how many and how many are done, with ungrouped tasks at the milestone’s own list', () => {
    show(section(1, { cards: [...chained, ...epics(4), ...epics(2, 20).map(c => ({ ...c, type: { name: 'Big bet', kind: 'INITIATIVE' as const } }))], ungrouped: { done: 2, total: 5, atRisk: 1 } }))
    expect(group('Initiatives').getByText('2 with no links')).toBeTruthy()
    expect(group('Epics').getByText('4 with no links')).toBeTruthy()
    expect(screen.getByRole('region', { name: /^Epics/ }).textContent).toContain('1 of 4')
    const ungrouped = screen.getByRole('link', { name: /Ungrouped tasks/ })
    expect(ungrouped.getAttribute('href')).toBe('/milestones/BAKE-101#ungrouped')
    for (const said of ['5 in no epic or initiative', '1 at risk', '2 of 5']) expect(ungrouped.textContent).toContain(said)
    expect(shown()).toEqual(['Task 1', 'Task 2'])
    expect(screen.getAllByTestId('flow-line')).toHaveLength(5)
  })
  it('says while it is closed how many in it are at risk, and nothing where none is', () => {
    show(section(1, { cards: [...chained, card(10, { flow: waits(), atRisk: 'Due 3 days after Milestone 1' }), card(11, { flow: waits() })] }))
    const region = () => screen.getByRole('region', { name: /^Epics/ }).textContent
    expect(region()).toContain('1 at risk')
    fireEvent.click(screen.getByRole('button', { name: 'Show Epics' }))
    // Open, the card itself says it.
    expect(region()).not.toContain('1 at risk')
    expect(node(/Task 10/).textContent).toContain('At risk')
    cleanup()
    show(section(1, { cards: epics(3) }))
    expect(region()).not.toContain('at risk')
  })
  it('opens in its place with the same button, which keeps the keyboard and says its state, and stays one line', () => {
    show(section(1, { cards: [...chained, ...epics(3)] }))
    const button = screen.getByRole('button', { name: 'Show Epics' }), lines = screen.getAllByTestId('flow-line').length
    button.focus()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button)
    expect(document.activeElement).toBe(button)
    expect([button.getAttribute('aria-expanded'), button.getAttribute('aria-label')]).toEqual(['true', 'Hide Epics'])
    expect(within(screen.getByRole('list', { name: 'Epics' })).getAllByTestId('flow-card').map(n => n.dataset.title)).toEqual(['Task 10', 'Task 11', 'Task 12'])
    expect(screen.getAllByTestId('flow-line')).toHaveLength(lines)
    fireEvent.click(button)
    expect(shown()).toEqual(['Task 1', 'Task 2'])
  })
  it('has cards that light and open as any other, let go when their group is closed', () => {
    show(section(1, { cards: [...chained, ...epics(3)] }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Epics' }))
    fireEvent.click(node(/Task 11/))
    expect(faded()).toEqual(['Task 1', 'Task 10', 'Task 12', 'Task 2'].sort((a, b) => shown().indexOf(a) - shown().indexOf(b)))
    fireEvent.click(screen.getByRole('button', { name: 'Hide Epics' }))
    expect(faded()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Show Epics' }))
    fireEvent.click(node(/Task 11/))
    fireEvent.click(node(/Task 11/))
    expect(where()).toBe('/tasks/BAKE-11')
  })
  it('is drawn as itself where it is one, and is not there where there is none', () => {
    show(section(1, { cards: [...chained, card(3, { flow: waits() })] }))
    expect(shown()).toEqual(['Task 1', 'Task 2', 'Task 3'])
    expect(screen.queryAllByTestId('flow-group')).toEqual([])
    expect(screen.queryByTestId('ungrouped-card')).toBeNull()
  })
  it('leads to a milestone where nothing has a link, and says what the filters hide', () => {
    show(section(1, { cards: [], ungrouped: { done: 3, total: 10, atRisk: 0 }, hidden: 2 }))
    expect(shown()).toEqual([])
    expect(finish()).toBeTruthy()
    expect(screen.getAllByTestId('flow-line')).toHaveLength(1)
    expect(screen.getByText('2 cards hidden by the filters')).toBeTruthy()
  })
  it('is open where something was just made in it @SC-2470', () => {
    const s = section(1, { cards: epics(3) })
    render(<MemoryRouter><MilestonePart section={s} saysProject={false} how={{ ...how, fresh: ['t11'] }} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Hide Epics' })).toBeTruthy()
    expect(node(/Task 11/)).toBeTruthy()
  })
  it('has no line under No milestone, where ungrouped tasks open a list of their own', () => {
    render(<MemoryRouter><NoMilestonePart href="/milestones/none" none={without(epics(3), { ungrouped: { done: 12, total: 415, atRisk: 0 } })} titled={false} how={how} /></MemoryRouter>)
    expect(group('Epics').getByText('3 with no links')).toBeTruthy()
    expect(screen.queryAllByTestId('flow-line')).toEqual([])
    const ungrouped = screen.getByTestId('ungrouped-card')
    expect([ungrouped.getAttribute('href'), ungrouped.textContent]).toEqual(['/milestones/none', 'Ungrouped tasks415 in no epic or initiative12 of 415 done'])
  })
  it('shows ungrouped tasks under No milestone where there is no epic at all', () => {
    render(<MemoryRouter><NoMilestonePart href="/milestones/none" none={without([], { ungrouped: { done: 0, total: 7, atRisk: 0 } })} titled={false} how={how} /></MemoryRouter>)
    expect(screen.getByTestId('ungrouped-card').textContent).toContain('7 in no epic or initiative')
  })
})

describe('links between two cards @SC-2437', () => {
  const links = [{ waits: { key: 'BAKE-11', title: 'Test the oven' }, on: { key: 'BAKE-12', title: 'Fit the oven' } }, { waits: { key: 'BAKE-13', title: 'Bake a loaf' }, on: { key: 'BAKE-14', title: 'Order flour' } }]
  const several = section(1, { cards: [card(1, { flow: waits() }), card(2, { flow: { ...waits(), cards: [{ id: 't1', links, count: 2 }] } })] })
  it('are one line with their number, which lists them', () => {
    show(several)
    fireEvent.click(screen.getByRole('button', { name: '2 links: Task 2 waits for Task 1' }))
    const list = within(screen.getByRole('dialog', { name: '2 links' }))
    expect(list.getAllByRole('listitem').map(l => l.textContent)).toEqual(['Test the oven BAKE-11 waits for Fit the oven BAKE-12', 'Bake a loaf BAKE-13 waits for Order flour BAKE-14'])
    expect(list.getAllByRole('link')[0]!.getAttribute('href')).toBe('/tasks/BAKE-11')
    expect(faded()).toEqual([])
  })
  it('say how many more there are than are listed', () => {
    show(section(1, { cards: [card(1, { flow: waits() }), card(2, { flow: { ...waits(), cards: [{ id: 't1', links, count: 42 }] } })] }))
    fireEvent.click(screen.getByRole('button', { name: '42 links: Task 2 waits for Task 1' }))
    const list = within(screen.getByRole('dialog', { name: '42 links' }))
    expect(list.getAllByRole('listitem')).toHaveLength(2)
    expect(list.getByText('and 40 more')).toBeTruthy()
  })
  it('go each way where the two wait for each other, and one alone has no number', () => {
    show(section(1, { cards: [card(1, { flow: waits(['t2']) }), card(2, { flow: waits(['t1']) })] }))
    expect(screen.getAllByTestId('flow-line').filter(l => l.hasAttribute('data-back'))).toHaveLength(1)
    expect(screen.queryAllByTestId('flow-number')).toEqual([])
    for (const n of [1, 2]) expect(document.getElementById(node(new RegExp(`Task ${n}`)).getAttribute('aria-describedby')!)!.textContent).toBe(`Waits for Task ${3 - n}.`)
  })
})

describe('what a card holds up that has no card here @SC-2437', () => {
  it('is a line on it', () => {
    show(section(1, { cards: [card(1, { flow: { ...waits(), holdsUp: [{ id: 'x', key: 'VANS-9', title: 'New round', milestone: 'Vans ready' }] } })] }))
    expect(node(/Task 1/).textContent).toContain('Holds up New round · Vans ready')
  })
})

describe('No milestone as a flow @SC-2437', () => {
  it('ends at nothing', () => {
    render(<MemoryRouter><NoMilestonePart href="/milestones/none" none={without([card(1, { flow: waits() }), card(2, { flow: waits(['t1']) })], { hidden: 1 })} titled={false} how={how} /></MemoryRouter>)
    expect(screen.getAllByTestId('flow-card').map(n => n.dataset.kind)).toEqual(['card', 'card'])
    expect(screen.getAllByTestId('flow-line')).toHaveLength(1)
    expect(screen.getByText('1 card hidden by the filters')).toBeTruthy()
  })
})

describe('many lines @SC-2437', () => {
  const many = section(1, { cards: [card(1, { flow: waits() }), ...Array.from({ length: 29 }, (_, n) => card(n + 2, { flow: waits(['t1']) }))] })
  it('draws the longest chain’s, and a chosen card’s own', () => {
    show(many)
    expect(screen.getByText(/only the longest chain is drawn/)).toBeTruthy()
    expect(screen.getAllByTestId('flow-line')).toHaveLength(2)
    fireEvent.click(screen.getAllByTestId('flow-card').find(n => n.dataset.title === 'Task 7')!)
    expect(screen.getAllByTestId('flow-line')).toHaveLength(2)
    expect(faded()).toHaveLength(28)
  })
})

describe('the zoom @SC-2437', () => {
  it('goes by tenths between its ends, and Fit never past the size at rest', () => {
    expect([zoomed(1, 0.1), zoomed(0.72, -0.1), zoomed(1.5, 0.1), zoomed(0.3, -0.1)]).toEqual([1.1, 0.6, 1.5, 0.3])
    expect([fitting(600, 1200), fitting(2000, 1200), fitting(100, 9000)]).toEqual([0.5, 1, 0.3])
    expect(flowWidth({ cols: 1, nodes: [] })).toBe(256)
  })
  it('answers its buttons', () => {
    const onZoom = vi.fn()
    render(<ZoomTools zoom={1} flows={[{ cards: plan.cards, ends: true, ungrouped: false }]} onZoom={onZoom} />)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(onZoom).toHaveBeenLastCalledWith(1.1)
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }))
    expect(onZoom).toHaveBeenCalledTimes(2)
  })
})
