// @vitest-environment jsdom
/** The roadmap as a flow (roadmap.md RD8): what a press lights and opens, what is elsewhere or out of sight, and the zoom. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { card, section, unopened } from '../../__tests__/roadmapFixtures'
import type { RoadmapSection } from '../../roadmapRead'
import { FlowSection, ZoomTools } from '../roadmap/FlowSections'
import { fitting, flowWidth, zoomed } from '../roadmap/flowGeometry'

const waits = (cards: string[] = [], unseen = 0) => ({ cards, unseen, elsewhere: [] as { id: string; key: string; title: string; state: 'TODO'; milestone: string | null }[] })
const plan = section(1, { cards: [
  card(1, { waitsOn: { ...waits([], 2), elsewhere: [{ id: 'x', key: 'VANS-9', title: 'New round', state: 'TODO', milestone: 'Vans ready' }] } }),
  card(2, { waitsOn: waits(['t1']) }), card(4, { waitsOn: waits(['t1']) }), card(3, { waitsOn: waits() }),
] })
function Where() { return <output data-testid="where">{useLocation().pathname}</output> }
const show = (s: RoadmapSection = plan) => render(<MemoryRouter initialEntries={['/roadmap']}><FlowSection section={s} zoom={1} /><Where /></MemoryRouter>)
const node = (title: string | RegExp) => screen.getByRole('button', { name: title })
const faded = () => screen.getAllByTestId('flow-card').filter(n => n.className.includes('opacity-25')).map(n => n.title)
const where = () => screen.getByTestId('where').textContent
afterEach(cleanup)

describe('pressing a card', () => {
  it('lights what it waits on and what waits on it; again, opens it', () => {
    show()
    fireEvent.click(node(/Task 2/))
    expect(node(/Task 2/).getAttribute('aria-pressed')).toBe('true')
    expect(faded()).toEqual(['Task 4'])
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
    fireEvent.click(screen.getByRole('list', { name: /^What waits on what/ }).parentElement!.parentElement!)
    expect(faded()).toEqual([])
  })
  it('opens the milestone, and not one the person can’t open', () => {
    show()
    fireEvent.click(node('Milestone 1'))
    fireEvent.click(node('Milestone 1'))
    expect(where()).toBe('/milestones/BAKE-101')
    cleanup()
    show(unopened(1, { cards: [card(1), card(2, { waitsOn: waits(['t1']) })] }))
    fireEvent.click(node('Milestone 1'))
    fireEvent.click(node('Milestone 1'))
    expect(where()).toBe('/roadmap')
  })
})

describe('what it waits on elsewhere', () => {
  it('is dashed, with its key and milestone; what is out of sight is a number that opens nothing', () => {
    show()
    expect(node(/New round/).textContent).toContain('VANS-9 · Vans ready')
    const unseen = node("2 in projects you can't see")
    for (const n of [node(/New round/), unseen]) expect(n.className).toContain('border-dashed')
    expect(screen.getAllByTestId('flow-line').filter(l => l.getAttribute('stroke-dasharray'))).toHaveLength(2)
    fireEvent.click(unseen)
    fireEvent.click(unseen)
    expect(where()).toBe('/roadmap')
  })
  it('is said to who can’t see the lines', () => {
    show()
    const about = document.getElementById(node(/Task 1/).getAttribute('aria-describedby')!)!
    expect(about.textContent).toBe("Waits on New round, 2 in projects you can't see.")
  })
})

describe('what waits on nothing, and nothing waits on', () => {
  it('stands beneath the flow as a card, opened by one press', () => {
    show()
    const rest = within(screen.getByRole('list', { name: 'What waits on nothing in Milestone 1' }))
    expect(rest.getAllByRole('link').map(l => l.getAttribute('href'))).toEqual(['/tasks/BAKE-3'])
    expect(rest.getByRole('link').getAttribute('draggable')).toBe('false')
    expect(screen.getAllByTestId('flow-card').map(n => n.title)).not.toContain('Task 3')
  })
  it('is all there is, with no flow and no milestone card, where no card waits', () => {
    show(section(1, { cards: [card(1, { waitsOn: waits() }), card(2, { waitsOn: waits() })] }))
    expect(screen.queryAllByTestId('flow-card')).toEqual([])
    expect(screen.queryAllByTestId('flow-line')).toEqual([])
    expect(within(screen.getByRole('list')).getAllByRole('link')).toHaveLength(2)
  })
})

describe('many lines', () => {
  const many = section(1, { cards: [card(1, { waitsOn: waits() }), ...Array.from({ length: 29 }, (_, n) => card(n + 2, { waitsOn: waits(['t1']) }))] })
  it('draws the longest chain’s, and a chosen card’s own', () => {
    show(many)
    expect(screen.getByText(/only the longest chain is drawn/)).toBeTruthy()
    expect(screen.getAllByTestId('flow-line')).toHaveLength(2)
    fireEvent.click(screen.getAllByTestId('flow-card').find(n => n.title === 'Task 7')!)
    expect(screen.getAllByTestId('flow-line')).toHaveLength(2)
    expect(faded()).toHaveLength(28)
  })
})

describe('the zoom', () => {
  it('goes by tenths between its ends, and Fit never past the size at rest', () => {
    expect([zoomed(1, 0.1), zoomed(0.72, -0.1), zoomed(1.5, 0.1), zoomed(0.3, -0.1)]).toEqual([1.1, 0.6, 1.5, 0.3])
    expect([fitting(600, 1200), fitting(2000, 1200), fitting(100, 9000)]).toEqual([0.5, 1, 0.3])
    expect(flowWidth({ cols: 1 })).toBe(230)
  })
  it('answers its buttons', () => {
    const onZoom = vi.fn()
    render(<ZoomTools zoom={1} sections={[plan]} onZoom={onZoom} />)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(onZoom).toHaveBeenLastCalledWith(1.1)
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }))
    expect(onZoom).toHaveBeenCalledTimes(2)
  })
})
