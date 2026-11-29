/**
 * Leaving stops work, and losing access to a place stops a person's runs there (collaboration security rules 13 and
 * 22; safeguards, section 6): which outstanding work is stopped, in what order, under whom, and that a check that
 * cannot answer stops nothing. Against the real database: `leavingAndAccess.integration.test.ts`.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { inStopOrder, stopDepartedWork, stopReason, stopWorkNoLongerEntitled, type OutstandingWork, type StoppingDeps } from '../stopping'

const op = (id: string, over: Partial<OutstandingWork> = {}): OutstandingWork => ({
  id, conversationId: 'c1', state: 'RUNNING', authorisedById: 'mia', boundaryType: 'project', boundaryId: 'storefront', home: 'PROJECT', ...over,
})

function deps(over: Partial<StoppingDeps> & { ops?: OutstandingWork[] } = {}) {
  const stops: Array<[string, string, string]> = []
  const cleared: Array<[string, string]> = []
  const d: StoppingDeps = {
    outstanding: async () => over.ops ?? [],
    peopleOf: async () => new Map([['c1', new Set(['sam', 'mia'])]]),
    canAccess: async () => true,
    stop: async (c, o, by) => { stops.push([c, o, by]) },
    clearContinuations: async (c, p) => { cleared.push([c, p]); return 0 },
    ...over,
  }
  return { d, stops, cleared }
}

describe('which work stops @SC-2290', () => {
  it('stops only on a definite no, and never in a task conversation', () => {
    expect(stopReason(op('a'), false, true)).toBe('not-a-member')
    expect(stopReason(op('a'), true, false)).toBe('lost-access')
    expect(stopReason(op('a'), true, true)).toBeNull()
    expect(stopReason(op('a'), null, null)).toBeNull()
    expect(stopReason(op('a', { home: 'TASK' }), false, false)).toBeNull()
  })

  it('stops what has not started before what runs, so a worker queue never moves on to a brief about to stop', () => {
    const ordered = inStopOrder([op('run'), op('wait', { state: 'WAITING_FOR_APPROVAL' }), op('queued', { state: 'QUEUED' })])
    expect(ordered.map(o => o.id)).toEqual(['queued', 'wait', 'run'])
  })
})

describe('leaving or being removed stops that person\'s work (rule 22)', () => {
  it('stops everything they authorised there, under whoever removed them, and clears their next steps', async () => {
    const { d, stops, cleared } = deps({ ops: [op('w1'), op('q1', { state: 'QUEUED' }), op('t1', { home: 'TASK' })] })
    const summary = await stopDepartedWork('c1', 'mia', 'sam', d)
    expect(stops).toEqual([['c1', 'q1', 'sam'], ['c1', 'w1', 'sam']])
    expect(summary).toEqual({ stopped: ['q1', 'w1'], failed: [] })
    expect(cleared).toEqual([['c1', 'mia']])
  })

  it('a stop the site does not take is reported as failed and left for the next sweep; nothing throws', async () => {
    const { d } = deps({ ops: [op('w1'), op('w2')], stop: async (_c, o) => { if (o === 'w1') throw new Error('offline') } })
    expect(await stopDepartedWork('c1', 'mia', 'mia', d)).toEqual({ stopped: ['w2'], failed: ['w1'] })
  })
})

describe('the sweep: work whose person may no longer have it (rules 13 and 22, and the retry)', () => {
  it('stops the work of someone no longer in the conversation, and of someone who lost its place, under their own name', async () => {
    const { d, stops, cleared } = deps({
      ops: [op('gone', { authorisedById: 'leo' }), op('lost'), op('fine', { authorisedById: 'sam' })],
      canAccess: async (place, person) => !(person === 'mia' && place === 'project:storefront'),
    })
    await stopWorkNoLongerEntitled({}, d)
    expect(stops).toEqual([['c1', 'gone', 'leo'], ['c1', 'lost', 'mia']])
    // Losing a place leaves them a member: only the one who left has their next steps cleared.
    expect(cleared).toEqual([['c1', 'leo']])
  })

  it('leaves work alone when the checks cannot answer, or the conversation has no member rows of its own', async () => {
    const throwing = deps({ ops: [op('a')], peopleOf: async () => { throw new Error('db down') }, canAccess: async () => { throw new Error('db down') } })
    expect((await stopWorkNoLongerEntitled({}, throwing.d)).stopped).toEqual([])
    const noRows = deps({ ops: [op('a', { authorisedById: 'leo', boundaryType: null, boundaryId: null })], peopleOf: async () => new Map() })
    expect((await stopWorkNoLongerEntitled({}, noRows.d)).stopped).toEqual([])
  })

  it('asks again each sweep until the work has ended (a stop is retried until its site confirms)', async () => {
    let ended = false
    const ops = () => (ended ? [] : [op('w1', { authorisedById: 'leo' })])
    const { d, stops } = deps({ outstanding: async () => ops() })
    await stopWorkNoLongerEntitled({}, d)
    await stopWorkNoLongerEntitled({ siteId: 's1' }, d)
    ended = true
    await stopWorkNoLongerEntitled({}, d)
    expect(stops.map(s => s[1])).toEqual(['w1', 'w1'])
  })
})
