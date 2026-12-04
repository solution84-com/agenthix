/**
 * Agents never move content between places, and the cap holds (the unit's agent conversations spec, security rules
 * 2 and 3): only a task's run asks, never an answering run; only an agent in the run's own shared project, whatever
 * else the run's person can access, refused before anything is made, spent or sent, in words that say nothing of
 * other projects; at the cap nobody is asked and the task says so. The database is a fake;
 * agentConversations.integration.test.ts runs it for real.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
const ev = vi.hoisted(() => ({ changed: [] as string[] }))
vi.mock('../askEvents', () => ({ agentAskChanged: (taskId: string, askId: string) => { ev.changed.push(`${taskId}:${askId}`) } }))

const h = vi.hoisted(() => {
  const state = {
    projects: [] as { id: string; key: string; name: string; personalOwnerId: string | null; personalSpace: boolean }[],
    projectAgents: [] as { projectId: string; agent: { id: string; handle: string; name: string } }[],
    projectLookups: [] as string[],
    conversationsMade: 0,
    access: new Set<string>(),
    exchanges: 0,
    cap: 20,
    written: [] as unknown[],
    comments: [] as unknown[],
    dispatched: [] as unknown[],
    asks: [] as Record<string, unknown>[],
    dispatchFails: null as string | null,
    conversationPerson: 'mia',
    siteTooOld: null as string | null,
    modelServes: true,
    dispatchError: null as Error | null,
  }
  const ref = (where: { OR: Array<Record<string, string>> }) => (row: Record<string, unknown>) => where.OR.some(c => Object.entries(c).every(([k, v]) => row[k] === v))
  const prisma = {
    project: {
      findFirst: async ({ where }: { where: { id: string; personalOwnerId: null; personalSpace: false } }) => {
        state.projectLookups.push(where.id)
        return state.projects.find(p => p.id === where.id && p.personalOwnerId === where.personalOwnerId && p.personalSpace === where.personalSpace) ?? null
      },
    },
    projectAgent: {
      findFirst: async ({ where }: { where: { projectId: string; agent: { OR: Array<Record<string, string>> } } }) =>
        state.projectAgents.find(r => r.projectId === where.projectId && ref(where.agent)(r.agent)) ?? null,
    },
    agent: { findUniqueOrThrow: async () => ({ id: 'kernel', name: 'Kernel' }) },
    task: { findUniqueOrThrow: async () => ({ number: 14, project: { key: 'QR' } }) },
    user: { findUnique: async () => ({ displayName: 'Mia' }) },
    agentConversation: {
      findUnique: async () => { state.conversationsMade += 1; return { conversationId: 'c1', personId: state.conversationPerson } },
    },
    agentAskCounter: { upsert: async () => ({}), updateMany: async () => ({ count: 1 }) },
    $executeRaw: async () => {
      if (state.exchanges >= state.cap) return 0
      state.exchanges += 1
      return 1
    },
    conversationMessage: { update: async () => ({}) },
    agentAsk: {
      create: async ({ data }: { data: Record<string, unknown> }) => { const a = { id: `ask-${state.asks.length + 1}`, ...data }; state.asks.push(a); return a },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(state.asks.find(a => a.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { Object.assign(state.asks.find(a => a.id === where.id)!, data); return { count: 1 } },
    },
  }
  return { state, prisma }
})

vi.mock('wasp/server', () => ({ prisma: h.prisma }))
vi.mock('../../../server/controlplane/runOnBehalfOf', () => ({ personOfRun: async () => 'mia' }))
vi.mock('../../../server/controlplane/capabilityRun', () => ({ runOfCapability: async (_c: unknown, runId: string) => (runId === 'run-1' ? { id: 'run-1' } : null) }))
vi.mock('../../../projects/taskOnBehalfOf', () => ({ personMayWorkInProject: async (projectId: string) => h.state.access.has(`project:${projectId}`) }))
vi.mock('../../store/messages', () => ({ appendMessage: async (input: unknown) => { h.state.written.push(input); return { message: { id: 'q1' } } } }))
vi.mock('../../../projects/taskStateService', () => ({ createTaskComment: async (c: unknown) => { h.state.comments.push(c) } }))
vi.mock('../answeringSite', () => ({
  ANSWERING_SITE_TOO_OLD: 'too old',
  answeringSiteRefusal: async () => h.state.siteTooOld,
}))
vi.mock('../answeringModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../answeringModel')>()),
  answeringModelServes: async () => h.state.modelServes,
}))
vi.mock('../answeringWorker', () => ({
  answeringWorker: async () => ({ id: 'worker-1' }),
  dispatchAnsweringRun: async (...args: unknown[]) => {
    if (h.state.dispatchError) throw h.state.dispatchError
    if (h.state.dispatchFails) throw new Error(h.state.dispatchFails)
    h.state.dispatched.push(args)
    return { runId: 'answer-run-1' }
  },
}))

import { askAgentOp, AGENT_EXCHANGE_CAP } from '../askAgent'
import { AnswerNotStarted } from '../failures'
import type { CallerContext } from '../../../server/controlplane/types'

const run = (over: Record<string, unknown> = {}): CallerContext => ({
  kind: 'run',
  claims: { taskId: 't1', projectId: 'shop', agentId: 'kernel', sessionId: 's1', siteId: 'site-1', ...over } as never,
})
const args = (over: Record<string, unknown> = {}) => ({ agent: 'Architect', question: 'How are payments reconciled?', runId: 'run-1', ...over })

beforeEach(() => {
  Object.assign(h.state, { exchanges: 0, cap: AGENT_EXCHANGE_CAP, written: [], comments: [], dispatched: [], asks: [], dispatchFails: null, conversationPerson: 'mia', siteTooOld: null, modelServes: true, dispatchError: null, projectLookups: [], conversationsMade: 0 })
  h.state.projects = [
    { id: 'shop', key: 'QR', name: 'Storefront', personalOwnerId: null, personalSpace: false },
    { id: 'pay', key: 'PAY', name: 'Payments', personalOwnerId: null, personalSpace: false },
    { id: 'lab', key: 'LAB', name: 'Lab', personalOwnerId: null, personalSpace: false },
    { id: 'mine', key: 'MINE', name: 'Mine', personalOwnerId: 'mia', personalSpace: false },
  ]
  h.state.projectAgents = [
    { projectId: 'shop', agent: { id: 'architect', handle: 'architect', name: 'Architect' } },
    { projectId: 'shop', agent: { id: 'kernel', handle: 'kernel', name: 'Kernel' } },
    { projectId: 'pay', agent: { id: 'ledger', handle: 'ledger', name: 'Ledger' } },
  ]
  h.state.access = new Set(['project:shop', 'project:pay'])
})

const nothingHappened = () => {
  expect(h.state.written).toEqual([])
  expect(h.state.dispatched).toEqual([])
  expect(h.state.asks).toEqual([])
}

beforeEach(() => { ev.changed = [] })

describe('ask_agent refuses @SC-2293', () => {
  it('a caller that is no run', async () => {
    await expect(askAgentOp({ kind: 'connection' } as never, args())).rejects.toMatchObject({ code: 'forbidden' })
    nothingHappened()
  })

  it('a run that is itself answering', async () => {
    await expect(askAgentOp(run({ answering: { conversationId: 'c0', projectId: 'pay' } }), args())).rejects.toMatchObject({ code: 'forbidden' })
    nothingHappened()
  })

  it('a run of no task', async () => {
    await expect(askAgentOp(run({ taskId: null }), args())).rejects.toMatchObject({ code: 'forbidden' })
    nothingHappened()
  })

  it('a run naming another run', async () => {
    await expect(askAgentOp(run(), args({ runId: 'someone-elses' }))).rejects.toMatchObject({ code: 'invalid' })
    nothingHappened()
  })

  it('an agent in another project, even one the run’s person can access: refused before anything is made, spent or sent', async () => {
    expect(h.state.access.has('project:pay')).toBe(true)
    const err = await askAgentOp(run(), args({ agent: 'Ledger', project: 'PAY' })).catch(e => e)
    expect(err).toMatchObject({ code: 'forbidden' })
    expect(err.message).toBe("You can ask only agents in Storefront. To use another project's knowledge, ask the person to ask in a conversation.")
    nothingHappened()
    expect(h.state.exchanges).toBe(0)
    expect(h.state.conversationsMade).toBe(0)
    // The other project is never looked up: only the run's own.
    expect(h.state.projectLookups).toEqual(['shop'])
    expect(h.state.comments).toEqual([expect.objectContaining({ taskId: 't1', content: 'Kernel can only ask agents in Storefront, so nobody was asked.' })])
  })

  it('an agent that works only in another project, named without one: the same refusal, naming nothing of elsewhere', async () => {
    const err = await askAgentOp(run(), args({ agent: 'Ledger' })).catch(e => e)
    expect(err).toMatchObject({ code: 'forbidden' })
    expect(err.message).toContain('You can ask only agents in Storefront, and "Ledger" is not one of them')
    expect(err.message).not.toContain('Payments')
    nothingHappened()
    expect(h.state.exchanges).toBe(0)
  })

  it('another project, whatever it is called and whether it exists or not, in the same words', async () => {
    const words = async (project: string) => (await askAgentOp(run(), args({ project })).catch(e => e)).message
    const accessible = await words('PAY')
    expect(await words('LAB')).toBe(accessible)
    expect(await words('NOPE')).toBe(accessible)
    expect(await words('MINE')).toBe(accessible)
    nothingHappened()
  })

  it('a run in a person’s own project', async () => {
    h.state.access.add('project:mine')
    await expect(askAgentOp(run({ projectId: 'mine' }), args())).rejects.toMatchObject({ code: 'forbidden' })
    nothingHappened()
  })

  it('an agent asking itself', async () => {
    await expect(askAgentOp(run(), args({ agent: 'Kernel' }))).rejects.toMatchObject({ code: 'invalid' })
    nothingHappened()
  })

  it('a run for another person than the one whose agent conversation the task has, without taking an exchange', async () => {
    h.state.conversationPerson = 'sam'
    await expect(askAgentOp(run(), args())).rejects.toMatchObject({ code: 'forbidden' })
    nothingHappened()
    expect(h.state.exchanges).toBe(0)
  })

  it('an asked place whose site is older than 1.4: refused before anything is sent, no exchange spent, the task told', async () => {
    h.state.siteTooOld = 'too old'
    await expect(askAgentOp(run(), args())).rejects.toMatchObject({ code: 'unavailable', message: 'too old' })
    nothingHappened()
    expect(h.state.exchanges).toBe(0)
    expect(h.state.comments).toEqual([expect.objectContaining({ taskId: 't1', content: expect.stringContaining('too old') })])
  })

  it('an asked agent with no working model: refused before anything is sent, no exchange spent, the run told who can fix it', async () => {
    h.state.modelServes = false
    const err = await askAgentOp(run(), args()).catch(e => e)
    expect(err).toMatchObject({ code: 'unavailable' })
    expect(err.message).toContain('Storefront has no working model for Architect')
    expect(err.message).toContain('organisation admin can set one up')
    nothingHappened()
    expect(h.state.exchanges).toBe(0)
    expect(h.state.comments).toEqual([expect.objectContaining({ taskId: 't1', content: expect.stringContaining('no working model') })])
  })

  it('a run whose person lost access to its own project', async () => {
    h.state.access.delete('project:shop')
    await expect(askAgentOp(run(), args())).rejects.toMatchObject({ code: 'forbidden' })
    nothingHappened()
  })
})

describe('the cap on exchanges', () => {
  it('asks while under it, then stops at it, says so on the task, and asks nobody', async () => {
    h.state.cap = 2
    await askAgentOp(run(), args())
    await askAgentOp(run(), args())
    await expect(askAgentOp(run(), args())).rejects.toMatchObject({ code: 'conflict' })
    expect(h.state.dispatched).toHaveLength(2)
    expect(h.state.written).toHaveLength(2)
    expect(h.state.comments).toEqual([expect.objectContaining({ taskId: 't1', content: expect.stringContaining('limit') })])
  })

  it('counts an ask whose answer could not start: the cap is not given back', async () => {
    h.state.cap = 1
    h.state.dispatchFails = 'the site is too old'
    await expect(askAgentOp(run(), args())).rejects.toMatchObject({ code: 'unavailable' })
    expect(h.state.asks[0]).toMatchObject({ state: 'FAILED' })
    h.state.dispatchFails = null
    await expect(askAgentOp(run(), args())).rejects.toMatchObject({ code: 'conflict' })
  })
})

describe('an answer that could not start', () => {
  it('keeps a fixed reason on the ask and tells the run that, never the error’s own words', async () => {
    h.state.dispatchFails = 'ECONNREFUSED 10.0.0.7: provider said sk-secret'
    const err = await askAgentOp(run(), args()).catch(e => e)
    expect(err).toMatchObject({ code: 'unavailable' })
    expect(err.message).not.toMatch(/ECONNREFUSED|sk-secret|10\.0\.0\.7/)
    expect(err.message).toContain('could not start')
    expect(h.state.asks[0]).toMatchObject({ state: 'FAILED', failureReason: 'site_could_not_start' })
  })

  it('keeps the reason hq refused with', async () => {
    h.state.dispatchError = new AnswerNotStarted('site_paused', 'paused until 03:00 for the upgrade')
    const err = await askAgentOp(run(), args()).catch(e => e)
    expect(err.message).toContain('paused for a scheduled change')
    expect(err.message).not.toContain('03:00')
    expect(h.state.asks[0]).toMatchObject({ state: 'FAILED', failureReason: 'site_paused' })
  })
})

describe('an ask', () => {
  it('of an agent in the run’s own project writes the question as the asking agent’s and gives it to the worker there', async () => {
    const out = await askAgentOp(run(), args({ project: 'QR' }))
    expect(out.asked).toBe(true)
    expect(out.text).toContain('End your turn')
    expect(h.state.written).toEqual([expect.objectContaining({ role: 'AGENT', agentId: 'kernel', alsoFrom: ['project:shop'], onlyFrom: true })])
    expect(h.state.asks[0]).toMatchObject({ personId: 'mia', place: 'project:shop', askingPlace: 'project:shop', askedAgentId: 'architect', askingRunId: 'run-1', answeringSessionId: 'worker-1', answeringRunId: 'answer-run-1' })
    expect(h.state.comments).toEqual([])
    expect(ev.changed).toHaveLength(1)
    expect(ev.changed[0]).toMatch(/^t1:/)
  })
})
