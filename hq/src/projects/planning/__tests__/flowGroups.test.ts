/** What has no links in a flow: its groups, where they stand, and what opening one moves (roadmap.md RD8c, RD8d). */
import { describe, expect, it } from 'vitest'
import { boxOf, CARD_H, CARD_W, FINISH_W, finishAt, flowHeight, flowWidth, frameOf, lineOf } from '../components/roadmap/flowGeometry'
import { groupId, UNGROUPED_NODE, withGroups } from '../flowGroups'
import { layoutFlow, litBy, MILESTONE_NODE, type FlowLayout, type FlowNode, type GroupKind } from '../flowLayout'
import type { RoadmapCard } from '../roadmapTypes'
import { card } from './roadmapFixtures'

const flow = (on: number[]) => ({ flow: { cards: on.map(o => ({ id: `t${o}`, links: [], count: 1 })), elsewhere: [], unseen: 0, holdsUp: [], holdsUpUnseen: 0 } })
const chain = (n: number, ends = true) => layoutFlow(Array.from({ length: n }, (_, i) => card(i + 1, flow(i === 0 ? [] : [i]))), ends)
const some = (from: number, n: number, kind: GroupKind = 'EPIC'): RoadmapCard[] => Array.from({ length: n }, (_, i) => card(from + i, { type: { name: 'Whatever', kind } }))
const grouped = (linked: FlowLayout | null, alone: RoadmapCard[], { ends = true, ungrouped = false, open = [] as GroupKind[] } = {}) => withGroups(linked, alone, { ends, ungrouped, open: which => open.includes(which) })!
const node = (l: FlowLayout, id: string) => l.nodes.find(n => n.id === id)!
const box = (l: FlowLayout, id: string) => boxOf(l, node(l, id))
const both = [...some(50, 4), ...some(70, 2, 'INITIATIVE')]

describe('the groups @SC-2484', () => {
  it('are the initiatives, the epics and the ungrouped tasks, under the rest in the first column, each with one line to the milestone', () => {
    const l = grouped(chain(3), both, { ungrouped: true }), under = [groupId('INITIATIVE'), groupId('EPIC'), UNGROUPED_NODE]
    expect(l.under.map(n => n.id)).toEqual(under)
    expect(l.under.map(n => [n.col, n.row])).toEqual([[0, 1], [0, 2], [0, 3]])
    expect(l.edges.filter(e => e.loose).map(e => [e.from, e.to])).toEqual(under.map(id => [id, MILESTONE_NODE]))
    // The keyboard comes to them after what they stand under, and before the milestone.
    expect(l.nodes.map(n => n.id)).toEqual(['t1', 't2', 't3', ...under, MILESTONE_NODE])
  })
  it('leave out one with nothing, and draw one alone as itself', () => {
    const l = grouped(chain(2), [...some(50, 1), ...some(70, 2, 'INITIATIVE')])
    expect(l.under.map(n => [n.kind, n.id])).toEqual([['group', groupId('INITIATIVE')], ['card', 't50']])
    expect(l.edges.filter(e => e.loose).map(e => e.from)).toEqual([groupId('INITIATIVE'), 't50'])
    expect(withGroups(chain(2), [], { ends: true, ungrouped: false, open: () => false })!.under).toEqual([])
    expect(withGroups(null, [], { ends: true, ungrouped: false, open: () => false })).toBeNull()
  })
  it('stand beside the milestone where nothing has a link, and lead nowhere with no milestone', () => {
    const only = grouped(null, [], { ungrouped: true })
    expect(only.nodes.map(n => [n.id, n.col, n.row])).toEqual([[UNGROUPED_NODE, 0, 0], [MILESTONE_NODE, 1, 0]])
    const none = grouped(chain(2, false), some(50, 3), { ends: false })
    expect([none.nodes.map(n => n.id), none.edges.map(e => e.to)]).toEqual([['t1', 't2', groupId('EPIC')], ['t2']])
    expect(grouped(null, some(50, 3), { ends: false }).nodes.map(n => n.id)).toEqual([groupId('EPIC')])
  })
  it('make no flow dense, and keep their lines in one that is', () => {
    const busy = layoutFlow([card(1, flow([])), ...Array.from({ length: 29 }, (_, n) => card(n + 2, flow([1])))])
    expect(busy.dense).toBe(true)
    expect(grouped(busy, both, { ungrouped: true }).edges.filter(e => e.loose)).toHaveLength(3)
    expect(grouped(chain(24), both, { ungrouped: true }).dense).toBe(chain(24).dense)
  })
})

describe('opening a group @SC-2485', () => {
  const right = (b: { x: number; width: number }) => b.x + b.width
  const spanOf = (l: FlowLayout) => (l.under[0] as Extract<FlowNode, { kind: 'group' }>).span
  it.each([['four columns, two opened', 4, both], ['one column', 1, some(50, 30)], ['two columns', 2, some(50, 4)]])('keeps its place, moves only what is below it and the finish line, and covers nothing: %s', (_what, columns, alone) => {
    const linked = chain(columns), shut = grouped(linked, alone, { ungrouped: true }), open = grouped(linked, alone, { ungrouped: true, open: ['EPIC', 'INITIATIVE'] })
    const first = open.under[0]!.id
    expect([box(open, first).x, box(open, first).y]).toEqual([box(shut, first).x, box(shut, first).y])
    for (const n of linked.nodes) if (n.kind !== 'milestone') expect(box(open, n.id)).toEqual(box(shut, n.id))
    for (const n of open.under) expect(box(open, n.id).x).toBe(0)
    expect(box(open, UNGROUPED_NODE).y).toBeGreaterThan(box(shut, UNGROUPED_NODE).y)
    expect([shut.cols, open.cols]).toEqual([columns + 1, Math.max(columns, 3) + 1])
    const boxes = open.nodes.map(n => boxOf(open, n))
    for (const b of boxes) expect(b.x >= 0 && right(b) <= flowWidth(open) && b.y >= 0 && b.y + b.height <= flowHeight(open)).toBe(true)
    boxes.forEach((a, n) => boxes.slice(n + 1).forEach(b => expect(a.x < right(b) && b.x < right(a) && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false)))
  })
  it('is as wide as its cards, up to three, however wide the flow', () => {
    expect([2, 3, 9].map(n => spanOf(grouped(chain(5), some(50, n), { open: ['EPIC'] })))).toEqual([2, 3, 3])
    expect(spanOf(grouped(null, some(50, 9), { open: ['EPIC'] }))).toBe(3)
    expect(grouped(null, some(50, 9), { open: ['EPIC'], ends: false }).cols).toBe(3)
  })
  it('leaves room in its frame for every card', () => {
    for (const span of [2, 3]) {
      const f = frameOf({ span, cards: some(50, 30) }), rows = Math.ceil(30 / span)
      expect(f.height).toBe(f.head + rows * CARD_H + (rows - 1) * f.gap + f.padding)
      expect((f.width - 2 * f.padding - (span - 1) * f.gap) / span).toBeGreaterThanOrEqual(CARD_W)
    }
  })
})

describe('the finish line @SC-2489', () => {
  const right = (b: { x: number; width: number }) => b.x + b.width
  it('is as tall as all that leads to it, with one card too, and its name counts in the width', () => {
    for (const l of [grouped(null, some(50, 1)), grouped(chain(3), both, { ungrouped: true, open: ['EPIC'] })]) {
      const end = box(l, MILESTONE_NODE)
      expect([end.y, end.height]).toEqual([0, flowHeight(l)])
      expect([finishAt(l), right(end)]).toEqual([end.x, flowWidth(l)])
      expect(end.width).toBe(FINISH_W)
    }
    expect(finishAt(chain(2, false))).toBeNull()
    expect(flowWidth(chain(1, false))).toBe(CARD_W)
  })
  /** The straight parts of a line, which are those that pass a column of cards. */
  const straight = (d: string) => {
    const points = [...d.matchAll(/([MCL]) ([^MCL]+)/g)].map(([, how, at]) => ({ how, at: at!.trim().split(/[ ,]+/).map(Number).slice(-2) as [number, number] }))
    return points.slice(1).flatMap((p, n) => (p.how === 'L' ? [{ from: points[n]!.at, to: p.at }] : []))
  }
  it.each<[string, FlowLayout]>([
    ['a chain, with two groups open', grouped(chain(5), both, { ungrouped: true, open: ['EPIC', 'INITIATIVE'] })],
    ['short flows beside a wide group', grouped(layoutFlow([card(1, flow([])), card(2, flow([1])), card(3, flow([])), card(4, flow([1, 3])), card(5, flow([3]))]), some(50, 7), { ungrouped: true, open: ['EPIC'] })],
    ['cards that end early beside a long chain', grouped(layoutFlow([...Array.from({ length: 6 }, (_, i) => card(i + 1, flow(i === 0 ? [] : [i]))), card(8, flow([1])), card(9, flow([2])), card(10, flow([3]))]), both, { ungrouped: true })],
  ])('is reached by a line from every last card and every group, none of which runs behind a card: %s', (_what, l) => {
    const last = l.nodes.filter(n => n.kind !== 'milestone' && !l.edges.some(e => e.from === n.id && e.to !== MILESTONE_NODE))
    expect(last.every(n => l.edges.some(e => e.from === n.id && e.to === MILESTONE_NODE))).toBe(true)
    for (const e of l.edges.filter(x => x.to === MILESTONE_NODE)) {
      const parts = straight(lineOf(l, e, node(l, e.from), node(l, e.to)).d)
      expect(parts.at(-1)!.to[0]).toBe(finishAt(l))
      for (const { from: [x1, y], to: [x2] } of parts) for (const n of l.nodes) {
        const b = boxOf(l, n)
        expect(n.kind !== 'milestone' && x1 < right(b) && x2 > b.x && y > b.y && y < b.y + b.height, `${e.from} behind ${n.id}`).toBe(false)
      }
    }
  })
  it('is reached from halfway down an open group', () => {
    const l = grouped(chain(3), both, { open: ['EPIC'] }), from = box(l, groupId('EPIC')), y = from.y + from.height / 2
    expect(lineOf(l, l.edges.find(e => e.from === groupId('EPIC'))!, node(l, groupId('EPIC')), node(l, MILESTONE_NODE)).d).toBe(`M ${right(from)} ${y} L ${finishAt(l)} ${y}`)
  })
})

describe('what one in a group lights @SC-2485', () => {
  it('is itself, its group and the milestone, and nothing beside it in the group', () => {
    const l = grouped(chain(2), some(50, 3), { open: ['EPIC'] })
    expect([...litBy(l, 't51')].sort()).toEqual([groupId('EPIC'), MILESTONE_NODE, 't51'].sort())
    expect(litBy(l, 't1').has('t50')).toBe(false)
  })
})
