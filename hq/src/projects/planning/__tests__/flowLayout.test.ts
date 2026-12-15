/** A milestone's flow, laid out (roadmap.md RD8). */
import { describe, expect, it } from 'vitest'
import { layoutFlow, litBy, MILESTONE_NODE, splitLinked, type FlowLayout } from '../flowLayout'
import type { CardFlow } from '../flow'
import { away, card } from './roadmapFixtures'

const waits = (over: Partial<CardFlow> = {}): CardFlow => ({ cards: [], elsewhere: [], unseen: 0, holdsUp: [], holdsUpUnseen: 0, ...over })
const links = (n: number) => ({ count: n, links: Array.from({ length: n }, (_, i) => ({ waits: { key: `W-${i}`, title: 'One' }, on: { key: `O-${i}`, title: 'Other' } })) })
/** Cards by number, each with the numbers of those it waits on. */
const cards = (plan: Record<number, number[]>) => Object.entries(plan).map(([n, on]) => card(Number(n), { flow: waits({ cards: on.map(o => ({ id: `t${o}`, ...links(1) })) }) }))
const elsewhere = (id: string) => away(1, { id })
const cols = (l: FlowLayout) => Object.fromEntries(l.nodes.map(n => [n.id, n.col]))
const lines = (l: FlowLayout) => l.edges.map(e => `${e.from}>${e.to}`).sort()

describe('columns and the longest chain @SC-2437', () => {
  it('puts each after what it waits on, and the milestone after what nothing waits on', () => {
    const l = layoutFlow(cards({ 1: [], 2: [1], 3: [2], 4: [] }))
    expect(cols(l)).toEqual({ t1: 0, t2: 1, t3: 2, t4: 2, [MILESTONE_NODE]: 3 })
    expect(lines(l)).toEqual(['t1>t2', 't2>t3', `t3>${MILESTONE_NODE}`, `t4>${MILESTONE_NODE}`])
    expect(l.chain).toEqual(['t1', 't2', 't3', MILESTONE_NODE])
    expect(l.nodes.filter(n => l.chain.includes(n.id)).map(n => n.row)).toEqual([0, 0, 0, 0])
    expect(l.cols).toBe(4)
  })
  it('puts a start right before the first that waits on it', () => {
    expect(cols(layoutFlow(cards({ 1: [], 2: [1], 3: [2, 4], 4: [] }))).t4).toBe(1)
  })
  it('draws a milestone nothing waits for, by itself', () => {
    const l = layoutFlow([])
    expect(l).toMatchObject({ cols: 1, chain: [MILESTONE_NODE], edges: [], rows: { min: 0, max: 0 } })
  })
})

describe('what is elsewhere @SC-2437', () => {
  it('is one card however many wait on it, and what is out of sight a number beside each', () => {
    const l = layoutFlow([
      card(1, { flow: waits({ elsewhere: [elsewhere('x')] }) }), card(2, { flow: waits({ elsewhere: [elsewhere('x')], unseen: 2 }) }),
    ])
    expect(l.nodes.filter(n => n.kind === 'elsewhere').map(n => n.id)).toEqual(['elsewhere:x'])
    expect(l.nodes.filter(n => n.kind === 'unseen')).toMatchObject([{ id: 'unseen:t2', count: 2 }])
    expect(lines(l)).toContain('unseen:t2>t2')
  })
  it('gives way on the chain to one in the milestone', () => {
    const l = layoutFlow([card(1, { flow: waits() }), card(2, { flow: waits({ elsewhere: [elsewhere('x')], cards: [{ id: 't1', ...links(1) }] }) })])
    expect(l.chain).toEqual(['t1', 't2', MILESTONE_NODE])
  })
})

describe('what stands alone @SC-2437', () => {
  it('neither waits for anything, here, elsewhere or out of sight, nor is waited for', () => {
    const { linked, alone } = splitLinked([
      card(1), card(2, { flow: waits() }), card(3, { flow: waits({ cards: [{ id: 't2', ...links(1) }] }) }), card(4, { flow: waits({ unseen: 1 }) }), card(5, { flow: waits({ elsewhere: [elsewhere('x')] }) }), card(6, { flow: waits() }),
      card(7, { flow: waits({ holdsUpUnseen: 1 }) }), card(8, { flow: waits({ holdsUp: [elsewhere('y')] }) }),
    ])
    expect(linked.map(c => c.id)).toEqual(['t2', 't3', 't4', 't5', 't7', 't8'])
    expect(alone.map(c => c.id)).toEqual(['t1', 't6'])
  })
})

describe('room @SC-2437', () => {
  it('gives every card, and every line passing a column, a place of its own', () => {
    const l = layoutFlow(cards({ 1: [], 2: [1], 3: [2], 4: [3, 1], 5: [1], 6: [], 7: [5, 2], 8: [1] }))
    const places = [...l.nodes, ...l.edges.flatMap(e => e.via)].map(s => `${s.col}:${s.row}`)
    expect(new Set(places).size).toBe(places.length)
    const skip = l.edges.find(e => e.from === 't1' && e.to === 't4')!
    expect(skip.via.map(s => s.col)).toEqual([1, 2])
    expect(l.rows).toEqual({ min: Math.min(...l.nodes.map(n => n.row), ...skip.via.map(s => s.row)), max: Math.max(...[...l.nodes, ...l.edges.flatMap(e => e.via)].map(s => s.row)) })
  })
  it('has the chain along the middle, and along the top where many rows would stand above it', () => {
    const fan = (many: number) => layoutFlow(cards({ 1: [], 2: [1], 3: [2], ...Object.fromEntries(Array.from({ length: many }, (_, n) => [n + 4, [1]])) }))
    expect(fan(6).rows.min).toBeLessThan(0)
    const tall = fan(40)
    expect(tall.rows.min).toBe(0)
    expect(tall.nodes.filter(n => tall.chain.includes(n.id)).every(n => n.row === 0)).toBe(true)
    const places = [...tall.nodes, ...tall.edges.flatMap(e => e.via)].map(s => `${s.col}:${s.row}`)
    expect(new Set(places).size).toBe(places.length)
  })
  it('goes left to right, then top to bottom, for the keyboard', () => {
    const order = layoutFlow(cards({ 1: [], 2: [1], 3: [1], 4: [2, 3] })).nodes
    expect(order.map(n => n.col)).toEqual([...order.map(n => n.col)].sort((a, b) => a - b))
  })
  it('says there are too many lines past what can be followed', () => {
    expect(layoutFlow(cards({ 1: [], 2: [1] })).dense).toBe(false)
    expect(layoutFlow(cards(Object.fromEntries(Array.from({ length: 30 }, (_, n) => [n + 1, []])))).dense).toBe(true)
  })
})

describe('two that each wait on something beneath the other @SC-2437', () => {
  it('are both drawn, with both lines, and still lead to the milestone', () => {
    const l = layoutFlow(cards({ 1: [2], 2: [1], 3: [1] }))
    expect(lines(l)).toEqual(expect.arrayContaining(['t1>t2', 't2>t1', 't1>t3']))
    expect(l.chain.at(-1)).toBe(MILESTONE_NODE)
    expect(l.chain.length).toBeGreaterThan(1)
    expect(Object.values(cols(l)).every(c => c >= 0 && c < l.cols)).toBe(true)
    expect([...litBy(l, 't1')].sort()).toEqual([MILESTONE_NODE, 't1', 't2', 't3'].sort())
  })
  it('even when nothing else is there', () => expect(layoutFlow(cards({ 1: [2], 2: [1] })).chain.at(-1)).toBe(MILESTONE_NODE))
  it('one line goes on and the other back, each with its own links', () => {
    const l = layoutFlow([card(1, { flow: waits({ cards: [{ id: 't2', ...links(3) }] }) }), card(2, { flow: waits({ cards: [{ id: 't1', ...links(1) }] }) })])
    const between = l.edges.filter(e => e.to !== MILESTONE_NODE)
    expect(between.map(e => e.back).sort()).toEqual([false, true])
    expect(between.map(e => `${e.from}>${e.to} ${e.links.length}`).sort()).toEqual(['t1>t2 1', 't2>t1 3'])
  })
})

describe('rounds @SC-2437', () => {
  const col = (l: FlowLayout, id: string) => l.nodes.find(n => n.id === id)!.col
  /** Every line goes right, or says that it goes back and does; nothing shares a place; and the milestone is reached. */
  const isReadable = (l: FlowLayout, count: number) => {
    expect(l.nodes).toHaveLength(count + 1)
    for (const e of l.edges) expect([e.back, col(l, e.from) < col(l, e.to)], `${e.from}>${e.to}`).toEqual([e.back, !e.back])
    const places = [...l.nodes, ...l.edges.flatMap(e => e.via)].map(s => `${s.col}:${s.row}`)
    expect(new Set(places).size).toBe(places.length)
    expect(l.chain.at(-1)).toBe(MILESTONE_NODE)
    expect(l.edges.some(e => e.to === MILESTONE_NODE)).toBe(true)
  }
  it.each<[string, Record<number, number[]>, number]>([
    ['three in a round', { 1: [3], 2: [1], 3: [2] }, 1],
    ['five in a round, with others before and after', { 1: [5, 6], 2: [1], 3: [2], 4: [3], 5: [4], 6: [], 7: [3] }, 1],
    ['two rounds that share a card', { 1: [2, 4], 2: [3], 3: [1], 4: [5], 5: [1] }, 2],
    ['a round inside a longer one', { 1: [4], 2: [1, 3], 3: [2], 4: [3] }, 2],
    ['four that all wait for each other', { 1: [2, 3, 4], 2: [1, 3, 4], 3: [1, 2, 4], 4: [1, 2, 3] }, 6],
  ])('%s are laid out once each, with only what closes a round going back', (_what, plan, back) => {
    const l = layoutFlow(cards(plan))
    isReadable(l, Object.keys(plan).length)
    expect(l.edges.filter(e => e.back)).toHaveLength(back)
    expect(lines(l).filter(e => !e.endsWith(MILESTONE_NODE))).toEqual(Object.entries(plan).flatMap(([n, on]) => on.map(o => `t${o}>t${n}`)).sort())
  })
  it('ends for any hundred cards that wait for each other any way', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let x = seed * 7919
      const next = (n: number) => { x = (x * 48271) % 2147483647; return x % n }
      const plan = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i + 1, [...new Set([next(100) + 1, next(100) + 1])].filter(o => o !== i + 1)]))
      isReadable(layoutFlow(cards(plan)), 100)
    }
  })
})

describe('what has no milestone @SC-2437', () => {
  it('is laid out the same, and ends nowhere', () => {
    const l = layoutFlow(cards({ 1: [], 2: [1], 3: [2], 4: [1] }), false)
    expect(l.nodes.map(n => n.id).sort()).toEqual(['t1', 't2', 't3', 't4'])
    expect(lines(l)).toEqual(['t1>t2', 't1>t4', 't2>t3'])
    expect([l.chain, l.cols]).toEqual([['t1', 't2', 't3'], 3])
  })
  it('even in a round', () => expect(layoutFlow(cards({ 1: [2], 2: [1] }), false)).toMatchObject({ cols: 2, edges: [{}, {}] }))
})

describe('what a card lights @SC-2437', () => {
  it('is what it waits on and what waits on it, however far, and nothing beside them', () => {
    const l = layoutFlow(cards({ 1: [], 2: [1], 3: [2], 4: [1] }))
    expect([...litBy(l, 't2')].sort()).toEqual([MILESTONE_NODE, 't1', 't2', 't3'].sort())
  })
})

describe('400 cards in one milestone @SC-2437', () => {
  /** Each waits on up to two of those before it, so the lines skip columns and cross. */
  const linked = cards(Object.fromEntries(Array.from({ length: 400 }, (_, i) => {
    const n = i + 1
    return [n, n % 8 === 0 ? [] : [...new Set([Math.max(1, n - 1 - (n % 7)), Math.max(1, n - 1 - (n % 13))])].filter(o => o < n)]
  })))
  const loose = cards(Object.fromEntries(Array.from({ length: 400 }, (_, n) => [n + 1, []])))
  it.each([['linked', linked], ['with no lines between them', loose]])('%s, are laid out in well under a second', (_what, many) => {
    const from = performance.now()
    const l = layoutFlow(many)
    const took = performance.now() - from
    expect(l.nodes).toHaveLength(401)
    if (process.env.FLOW_TIMES) process.stdout.write(`flow layout, 400 cards ${_what}: ${took.toFixed(1)} ms, ${l.edges.length} lines, ${l.cols} columns, ${l.rows.max - l.rows.min + 1} rows\n`)
    expect(took).toBeLessThan(1000)
  })
})
