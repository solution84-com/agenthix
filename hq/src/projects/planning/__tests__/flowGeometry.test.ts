/** Where a flow's lines go (roadmap.md RD8): beside and beneath the cards, never over one. */
import { describe, expect, it } from 'vitest'
import { boxOf, flowHeight, flowWidth, lineOf, numbersOf } from '../components/roadmap/flowGeometry'
import { layoutFlow, type FlowLayout } from '../flowLayout'
import { card } from './roadmapFixtures'

const flow = (plan: Record<number, number[]>, ends = true) => layoutFlow(Object.entries(plan).map(([n, on]) => card(Number(n), {
  flow: { cards: on.map(o => ({ id: `t${o}`, links: [], count: 0 })), elsewhere: [], unseen: 0, holdsUp: [], holdsUpUnseen: 0 },
})), ends)
const drawn = (l: FlowLayout) => l.edges.map((e, n) => ({ e, ...lineOf(l, e, l.nodes.find(x => x.id === e.from)!, l.nodes.find(x => x.id === e.to)!, n) }))

/** The corners of a line that goes back, which is made of straight parts. */
function corners(d: string) {
  let x = 0, y = 0
  return [...d.matchAll(/([MHV]) ([\d.-]+)(?: ([\d.-]+))?/g)].map(([, how, a, b]) => {
    if (how === 'M') { x = Number(a); y = Number(b) } else if (how === 'H') x = Number(a)
    else y = Number(a)
    return { x, y }
  })
}

describe('a line that goes back @SC-2437', () => {
  it.each<[string, Record<number, number[]>]>([
    ['to the card before', { 1: [2], 2: [1] }], ['across a long round', { 1: [5], 2: [1], 3: [2], 4: [3], 5: [4] }], ['between rows', { 1: [4], 2: [1], 3: [1], 4: [2, 3], 5: [3, 1], 6: [5] }],
  ])('%s, runs between the cards and inside the drawing', (_what, plan) => {
    const l = flow(plan)
    const back = drawn(l).filter(x => x.e.back)
    expect(back.length).toBeGreaterThan(0)
    for (const { d } of back) {
      const at = corners(d)
      for (const p of at) expect(p.x >= 0 && p.x <= flowWidth(l) && p.y >= 0 && p.y <= flowHeight(l), d).toBe(true)
      at.slice(1).forEach((to, n) => {
        const from = at[n]!
        for (const card of l.nodes.map(x => boxOf(l, x))) {
          const over = Math.max(from.x, to.x) > card.x && Math.min(from.x, to.x) < card.x + card.width && Math.max(from.y, to.y) > card.y && Math.min(from.y, to.y) < card.y + card.height
          expect(over, `${d} over a card at ${card.x},${card.y}`).toBe(false)
        }
      })
    }
  })
})

describe('the numbers on lines @SC-2437', () => {
  it('keep clear of each other where lines cross', () => {
    const at = numbersOf(drawn(flow({ 1: [], 2: [], 3: [1, 2], 4: [1, 2] })).filter(x => x.e.to !== 'milestone'))
    at.forEach((a, n) => at.slice(n + 1).forEach(b => expect(Math.abs(a.x - b.x) >= 24 || Math.abs(a.y - b.y) >= 24).toBe(true)))
  })
})
