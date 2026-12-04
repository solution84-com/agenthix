/**
 * The answering run's dispatch checks its site again, at the dispatch: a site older than 1.4 is sent nothing, since it
 * would run the worker read-write with the network; one at 1.4 is sent the run with its answering claim.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ refusal: null as string | null, dispatched: [] as unknown[], problem: null as string | null, hold: null as { message: string } | null }))
vi.mock('wasp/server', () => ({ prisma: {} }))
vi.mock('../../../projects/closedProject', () => ({ refuseRunInClosedProject: async () => undefined }))
vi.mock('../answeringSite', () => ({ siteRefusesAnswering: async () => h.refusal }))
vi.mock('../../../sessions/closedSession', () => ({ requireOpenSession: () => {} }))
vi.mock('../../../storage/primaryLocationService', () => ({ resolvePrimaryLocation: () => ({ ownerType: 'project', ownerId: 'pay' }) }))
vi.mock('../../../agents/overrides/agentOverrideService', () => ({ runBoundary: async () => ({ type: 'project', id: 'pay' }) }))
vi.mock('../../../agents/runModel', () => ({ chooseBoundaryRun: async () => ({ model: 'm', runtime: 'opencode' }) }))
vi.mock('../../../agents/runContext', () => ({ buildContext: async () => ({ memory: { items: [] }, webSearchKey: 'k', ...(h.problem ? { credentialProblem: h.problem } : {}) }), grantTargetOf: () => null }))
vi.mock('../../../server/identity/capabilityService', () => ({
  resolveCapabilityClaims: async () => ({ siteId: 'site-pay', answering: { conversationId: 'c1', projectId: 'pay' } }),
}))
vi.mock('../../../server/identity/tokenService', () => ({ signCapability: async () => ({ token: 'jwt' }) }))
vi.mock('../../../agents/runLimits/runLimitsService', () => ({ runLimitsFor: async () => ({ timeLimitMinutes: 60, turnLimit: 100 }) }))
vi.mock('../../../agents/dispatchPayloads', () => ({ toSeed: (s: unknown) => s }))
vi.mock('../../../sessions/siteRuntimeStore', () => ({ dispatchRun: async (siteId: string, payload: unknown) => { h.dispatched.push({ siteId, payload }); return { runId: 'r1' } } }))
vi.mock('../../../agents/dispatchSiteResolution', () => ({ resolveSiteIdForSession: async () => 'site-pay' }))
vi.mock('../../../sites/scheduled/runHold', () => ({ scheduledChangeHold: async () => h.hold }))

import { dispatchAnsweringRun } from '../answeringWorker'

const session = { id: 's1', model: null, conversationId: 'c1' } as never
const agent = { id: 'architect' } as never

beforeEach(() => { h.refusal = null; h.dispatched.length = 0; h.problem = null; h.hold = null })

describe("an answering run's dispatch @SC-2294", () => {
  it('sends nothing to a site older than 1.4, and says why', async () => {
    h.refusal = 'too old'
    await expect(dispatchAnsweringRun(session, agent, 'mia', 'q')).rejects.toMatchObject({ reason: 'site_too_old', message: 'too old' })
    expect(h.dispatched).toEqual([])
  })

  it('sends nothing when no model may run it, rather than letting it fail on the site', async () => {
    h.problem = 'No working provider serves this model'
    await expect(dispatchAnsweringRun(session, agent, 'mia', 'q')).rejects.toMatchObject({ reason: 'no_model' })
    expect(h.dispatched).toEqual([])
  })

  it('sends nothing to a site paused for a scheduled change', async () => {
    h.hold = { message: 'paused' }
    await expect(dispatchAnsweringRun(session, agent, 'mia', 'q')).rejects.toMatchObject({ reason: 'site_paused' })
    expect(h.dispatched).toEqual([])
  })

  it('sends a site at 1.4 the run, with no memory and no web-search key', async () => {
    await expect(dispatchAnsweringRun(session, agent, 'mia', 'q')).resolves.toEqual({ runId: 'r1' })
    expect(h.dispatched).toHaveLength(1)
    const { payload } = h.dispatched[0] as { payload: { context: Record<string, unknown>; startedBy: string } }
    expect(payload.startedBy).toBe('agent')
    expect(payload.context.memory).toBeUndefined()
    expect(payload.context.webSearchKey).toBeUndefined()
  })
})
