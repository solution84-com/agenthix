/** Every figure of a plan, over a small one: a bakery's opening, its ovens and its vans, each a project of its own. */
import { describe, expect, it } from 'vitest'
import {
  beneath, isPlanned, milestoneOf, milestoneTotal, outOfSightBeneath, outOfSightIn, planOf, progressByState, progressOf, riskOf, splitBy, tasksIn, unseenOf, upward, type PlanMilestone, type PlanTask,
} from '../progress'
import { cardsIn } from '../sections'

const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
let number = 0
const task = (id: string, projectId: string, more: Partial<PlanTask> = {}): PlanTask => ({
  id, projectId, number: ++number, title: `The ${id}`, kind: 'TASK', parentId: null, milestoneId: null, operationalSince: null, state: 'TODO', archived: false, start: null, due: null, rank: null, ...more,
})
const OPENING: PlanMilestone = { id: 'opening', projectId: 'bakery', name: 'Opening day', date: day('2027-05-01'), releasedAt: null }
const DELIVERY: PlanMilestone = { id: 'delivery', projectId: 'vans', name: 'First delivery', date: day('2027-06-01'), releasedAt: null }

/** open > kitchen > (oven > (gas, brick), till); van > (tyres, paint), with a milestone of its own, under open. */
const sample = (): PlanTask[] => [
  task('open', 'bakery', { milestoneId: 'opening' }),
  task('kitchen', 'bakery', { parentId: 'open', state: 'DONE' }),
  task('till', 'bakery', { parentId: 'kitchen' }),
  task('oven', 'ovens', { parentId: 'kitchen' }),
  task('gas', 'ovens', { parentId: 'oven', state: 'DONE' }),
  task('brick', 'bakery', { parentId: 'oven' }),
  task('van', 'vans', { parentId: 'open', milestoneId: 'delivery' }),
  task('tyres', 'vans', { parentId: 'van', state: 'DONE' }),
  task('paint', 'vans', { parentId: 'van' }),
]
const plan = (change: Record<string, Partial<PlanTask>> = {}, milestones = [OPENING, DELIVERY]) =>
  planOf(sample().map(t => ({ ...t, ...change[t.id] })), milestones)
const ids = (tasks: readonly PlanTask[]) => tasks.map(t => t.id)
const ALL = new Set(['bakery', 'ovens', 'vans'])
const BAKER = new Set(['bakery'])


describe('progress @SC-2417', () => {
  it('counts everything beneath, at every level, once each, and not the task itself', () => {
    expect(progressOf(plan(), 'open')).toEqual({ done: 3, total: 8 })
    expect(progressOf(plan(), 'oven')).toEqual({ done: 1, total: 2 })
    expect(progressOf(plan(), 'till')).toEqual({ done: 0, total: 0 })
    expect(ids(beneath(plan(), 'open'))).toEqual(['kitchen', 'van', 'till', 'oven', 'tyres', 'paint', 'gas', 'brick'])
  })
  it('says where the rest stand, by task state', () => {
    const p = plan({ till: { state: 'IN_PROGRESS' }, brick: { state: 'BACKLOG' } })
    expect(progressByState(p, 'kitchen', ALL)).toEqual({ done: 1, total: 4, backlog: 1, todo: 1, inProgress: 1 })
    // Of one they can't see, that it is there and whether it is done: never its state.
    expect(progressByState(p, 'kitchen', BAKER)).toEqual({ done: 1, total: 4, backlog: 1, todo: 0, inProgress: 1 })
    expect(progressByState(plan({ till: { state: 'IN_PROGRESS' }, brick: { state: 'BACKLOG' }, oven: { state: 'IN_PROGRESS' } }), 'kitchen', BAKER)).toEqual(progressByState(p, 'kitchen', BAKER))
  })
  it('a task put away unfinished is not counted, and one put away once done is; what is beneath either still is', () => {
    const p = plan({ oven: { archived: true }, gas: { archived: true } })
    expect(progressOf(p, 'kitchen')).toEqual({ done: 1, total: 3 })
  })
  it('ends on a circle written by hand, and is never beneath itself', () => {
    const p = plan({ open: { parentId: 'brick', milestoneId: null } })
    expect(ids(beneath(p, 'open'))).not.toContain('open')
    expect(progressOf(p, 'open').total).toBe(8)
    expect(milestoneOf(p, 'till')).toBeNull()
  })
  it("says how many of them a reader can't see", () => {
    expect(unseenOf(beneath(plan(), 'open'), BAKER)).toBe(5)
    expect(unseenOf(beneath(plan(), 'open'), ALL)).toBe(0)
  })
})

describe('milestones @SC-2426', () => {
  it("are a task's own, else its nearest ancestor's", () => {
    expect(milestoneOf(plan(), 'open')).toMatchObject({ milestone: OPENING, holder: { id: 'open' } })
    expect(milestoneOf(plan(), 'gas')).toMatchObject({ milestone: OPENING, holder: { id: 'open' } })
    expect(milestoneOf(plan(), 'paint')).toMatchObject({ milestone: DELIVERY, holder: { id: 'van' } })
    expect(milestoneOf(plan({ open: { milestoneId: null } }), 'till')).toBeNull()
  })
  it('hold each task once', () => {
    expect(ids(tasksIn(plan(), 'opening')).sort()).toEqual(['brick', 'gas', 'kitchen', 'open', 'oven', 'till'])
    expect(ids(tasksIn(plan(), 'delivery')).sort()).toEqual(['paint', 'tyres', 'van'])
  })
})

describe("a milestone's one total @SC-2431", () => {
  const inOpening = (p = plan()) => tasksIn(p, 'opening')
  const totalOf = (change: Parameters<typeof plan>[0] = {}) => { const p = plan(change); return milestoneTotal(p, inOpening(p)) }
  it('counts every task due for it once, how many are done, and how many are themselves due after it', () => {
    expect(totalOf()).toEqual({ done: 2, total: 6, atRisk: 0 })
    // One late task is one at risk, though everything it is under is at risk with it.
    expect(totalOf({ brick: { due: day('2027-05-20') } })).toEqual({ done: 2, total: 6, atRisk: 1 })
    expect(totalOf({ brick: { due: day('2027-05-20'), state: 'DONE' } })).toEqual({ done: 3, total: 6, atRisk: 0 })
  })
  it("leaves out what was put away unfinished, and what beneath it is due for another", () => {
    expect(totalOf({ till: { archived: true } }).total).toBe(5)
    expect(totalOf({ paint: { due: day('2027-07-01') } }).atRisk).toBe(0)
  })
  it('splits into one project and the others, none where a side has no tasks, and always adds up', () => {
    expect(splitBy(inOpening(), 'ovens')).toEqual({ here: { done: 1, total: 2 }, others: { done: 1, total: 4 } })
    expect(splitBy(inOpening(), 'vans')).toEqual({ here: null, others: { done: 2, total: 6 } })
    expect(splitBy(tasksIn(plan(), 'delivery'), 'vans')).toEqual({ here: { done: 1, total: 3 }, others: null })
  })
})

describe('at risk @SC-2418', () => {
  it('is a task due after its milestone, and whatever it is under, in words', () => {
    const p = plan({ till: { due: day('2027-05-20') } })
    expect(riskOf(p, 'till', ALL)).toBe('Due 19 days after Opening day')
    expect(riskOf(p, 'kitchen', ALL)).toBe('The till is due 19 days after Opening day')
    expect(riskOf(p, 'open', ALL)).toBe('The till is due 19 days after Opening day')
    expect(riskOf(p, 'oven', ALL)).toBeNull()
    expect(riskOf(plan({ till: { due: day('2027-05-02') } }), 'till', ALL)).toBe('Due 1 day after Opening day')
  })
  it('compares each with its own milestone', () => {
    const p = plan({ paint: { due: day('2027-05-20') } })
    expect(riskOf(p, 'open', ALL)).toBeNull()
    expect(riskOf(plan({ paint: { due: day('2027-06-03') } }), 'open', ALL)).toBe('The paint is due 2 days after First delivery')
  })
  it('compares nothing without both dates, once done or put away, on the day itself, or once the milestone is released', () => {
    const late = { due: day('2027-05-20') }
    for (const p of [
      plan({ till: { due: null } }), plan({ till: { ...late, state: 'DONE' } }), plan({ till: { ...late, archived: true } }), plan({ till: { due: day('2027-05-01') } }),
      plan({ till: late }, [{ ...OPENING, date: null }]), plan({ till: late }, [{ ...OPENING, releasedAt: new Date() }]),
    ]) expect(riskOf(p, 'open', ALL)).toBeNull()
  })
  it("names one the reader can see before one they can't, and never one they can't", () => {
    const oven = { due: day('2027-05-04') }
    expect(riskOf(plan({ oven }), 'open', BAKER)).toBe("A subtask you can't see is due after Opening day")
    expect(riskOf(plan({ oven, brick: { due: day('2027-05-03') } }), 'open', BAKER)).toBe('The brick is due 2 days after Opening day')
  })
  it('names no milestone elsewhere to a run kept to its project, nor how many days after it, which would tell its date', () => {
    const p = plan({ open: { milestoneId: 'delivery' }, till: { due: day('2027-06-03') }, oven: { due: day('2027-06-04') } })
    expect(riskOf(p, 'till', BAKER, true)).toBe('Due after its milestone')
    expect(riskOf(p, 'open', BAKER, true)).toBe('The till is due after its milestone')
    expect(riskOf(p, 'oven', new Set(['ovens']), true)).toBe('Due after its milestone')
    expect(riskOf(plan({ open: { milestoneId: 'delivery' }, oven: { due: day('2027-06-04') } }), 'open', BAKER, true)).toBe("A subtask you can't see is due after its milestone")
  })
  it("doesn't name a milestone that is only on what they can't see", () => {
    const p = plan({ paint: { due: day('2027-06-03') } })
    expect(riskOf(p, 'open', BAKER)).toBe("A subtask you can't see is due after its milestone")
    expect(riskOf(p, 'open', new Set(['bakery', 'vans']))).toBe('The paint is due 2 days after First delivery')
  })
})

describe('what is out of sight @SC-2416', () => {
  it('is gathered by the task that was put there, and adds up', () => {
    const found = outOfSightBeneath(plan(), 'open', BAKER)
    expect(found).toEqual([{ taskId: 'oven', direct: false, count: 2 }, { taskId: 'van', direct: true, count: 3 }])
    expect(found.reduce((n, f) => n + f.count, 0)).toBe(unseenOf(beneath(plan(), 'open'), BAKER))
    expect(outOfSightBeneath(plan(), 'open', ALL)).toEqual([])
  })
  it('in a milestone, is what is in that one alone', () => {
    expect(outOfSightIn(plan(), 'opening', BAKER)).toEqual([{ taskId: 'oven', direct: false, count: 2 }])
    expect(outOfSightIn(plan(), 'delivery', BAKER)).toEqual([{ taskId: 'van', direct: true, count: 3 }])
  })
  it('counts a task once, though it has the milestone and is under one that has', () => {
    const p = plan({ oven: { milestoneId: 'opening' } })
    expect(outOfSightIn(p, 'opening', BAKER)).toEqual([{ taskId: 'oven', direct: true, count: 2 }])
    expect(outOfSightIn(p, 'opening', BAKER).reduce((n, f) => n + f.count, 0)).toBe(unseenOf(tasksIn(p, 'opening'), BAKER))
  })
})

describe('what is kept from one task to the next @SC-2430 @SC-2472', () => {
  it('is what each would be told by itself, over any plan', () => {
    let seed = 7
    const random = (n: number) => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor((seed / 2_147_483_648) * n) }
    for (let round = 0; round < 200; round++) {
      const tasks = Array.from({ length: 30 }, (_, n): PlanTask => ({
        id: `${n}`, projectId: `p${random(3)}`, number: n, title: `${n}`, kind: random(3) ? 'EPIC' : 'TASK', parentId: n > 0 && random(6) ? `${random(n)}` : null, milestoneId: random(4) ? null : `m${random(3)}`, operationalSince: null,
        state: random(3) ? 'TODO' : 'DONE', archived: !random(5), start: null, due: null, rank: null,
      }))
      const p = planOf(tasks, ['m0', 'm1', 'm2'].map(id => ({ id, projectId: 'p0', name: id, date: null, releasedAt: null })))
      const due = (id: string) => upward(p, id).find(t => t.milestoneId !== null)?.milestoneId
      const looks = (t: PlanTask) => t.projectId !== 'p2'
      const cardOf = cardsIn(p, looks)
      for (const { id } of [...tasks].sort(() => random(2) - 0.5)) {
        expect(milestoneOf(p, id)?.milestone.id).toBe(due(id))
        const tops = upward(p, id).filter(t => t.kind === 'EPIC' && looks(t) && (due(id) === undefined ? !t.archived : isPlanned(t)) && due(t.id) === due(id))
        expect(cardOf(id)?.id).toBe(tops.at(-1)?.id)
      }
    }
  })
})
