/**
 * The up-front check that a working model serves the asked agent in its project, resolved as its answering run would
 * be: the place's models with no person, and a provider a run that runs as the project can be given.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  choice: { model: 'm', runtime: 'opencode', resolution: { model: { providerId: 'p1', model: 'm' } }, problem: null } as Record<string, unknown>,
  access: { provider: {} } as unknown,
  calls: [] as unknown[][],
}))
vi.mock('../../../agents/runModel', () => ({ chooseBoundaryRun: async (...a: unknown[]) => { h.calls.push(a); return h.choice } }))
vi.mock('../../../routing/reaching', () => ({ runModelAccess: async (...a: unknown[]) => { h.calls.push(a); return h.access } }))

import { answeringModelServes, noModelRefusal } from '../answeringModel'

beforeEach(() => {
  h.choice = { model: 'm', runtime: 'opencode', resolution: { model: { providerId: 'p1', model: 'm' } }, problem: null }
  h.access = { provider: {} }
  h.calls.length = 0
})

describe('whether a working model serves an answer @SC-2294', () => {
  it('resolves the project’s models for the agent with no person, and grants nothing', async () => {
    expect(await answeringModelServes('pay', 'architect')).toBe(true)
    expect(h.calls[0]).toEqual([{ type: 'project', id: 'pay' }, 'architect', null])
    // No grant target: a subscription is neither granted nor given.
    expect(h.calls[1]).toHaveLength(2)
  })

  it('says no when the resolver finds nothing that may run', async () => {
    h.choice = { model: '', runtime: 'claude', resolution: null, problem: 'No model' }
    expect(await answeringModelServes('pay', 'architect')).toBe(false)
  })

  it('says no when the resolved provider cannot be given to a run of the project', async () => {
    h.access = null
    expect(await answeringModelServes('pay', 'architect')).toBe(false)
  })

  it('tells the asking run which place, and who can set one up', () => {
    expect(noModelRefusal('Architect', 'Payments')).toMatch(/^Payments has no working model for Architect.*organisation admin can set one up/)
  })
})
