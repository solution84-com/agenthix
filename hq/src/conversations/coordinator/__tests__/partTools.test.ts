/**
 * A turn's tools cut to its part (the unit's collaboration spec, section 6; security rules 4, 15, 18 and 20): a
 * main-conversation turn is never given what a tool read from a place some member cannot access, so nothing it
 * streams or writes is drawn from one; and no approval or memory tool where more than one person reads.
 */
import { describe, expect, it, vi } from 'vitest'
import type { ToolAdapter, ToolCallOutcome } from '../../contract'
import { partFilterFrom, WHOLE } from '../../members/parts'
import type { AccessByPerson } from '../../members/rule'
import { NOT_PLACED, NOT_WHERE_OTHERS_READ, WITHHELD_FROM_PART, notInPart, offeredInPart, outcomeForPart, toolsForPart } from '../partTools'
import { runTurn } from '../turn'
import { claimed, harness, scriptedModel, usage } from './turnHarness'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const people = (map: Record<string, string[]>): AccessByPerson => new Map(Object.entries(map).map(([id, places]) => [id, new Set(places)]))
const samAndMia = people({ sam: [STOREFRONT, PAYMENTS], mia: [STOREFRONT] })
/** The main part of Sam and Mia's conversation: asked about a place, each answers from what they can access. */
const shared = partFilterFrom(null, samAndMia, async () => samAndMia)
const samAlone = partFilterFrom('ch-pay', people({ sam: [STOREFRONT, PAYMENTS] }), async () => people({ sam: [STOREFRONT, PAYMENTS] }))
const SECRET = 'Refund 4411 was paid twice'
const capability = turnCapability({ turnId: 'turn-1', actingUserId: 'sam' })
const options = { waitLimitMs: 1, signal: new AbortController().signal, mailbox: { operationSettled: vi.fn() } }

describe('rule 18: no approval or memory tool where others read @SC-2284', () => {
  const offered = [{ name: 'answer_approval' }, { name: 'remember' }, { name: 'recall' }, { name: 'start_work' }]

  it('offers neither to a turn in a part more than one person reads', () => {
    expect(offeredInPart(offered, shared).map(t => t.name)).toEqual(['start_work'])
    expect([...NOT_WHERE_OTHERS_READ].sort()).toEqual(['answer_approval', 'remember'])
  })

  it('offers both where one person reads the part, and where nothing is cut', () => {
    expect(offeredInPart(offered, samAlone)).toHaveLength(4)
    expect(offeredInPart(offered, WHOLE)).toHaveLength(4)
  })

  it('refuses a call that names one anyway, natively or through use_tool, before it runs', async () => {
    const call = vi.fn(async (): Promise<ToolCallOutcome> => ({ status: 'done', operationId: 'op', result: 'ran' }))
    const tools = toolsForPart({ toolsFor: async () => [], call }, shared)
    for (const asked of [
      { id: 'c1', name: 'answer_approval', input: { operationId: 'op-9', answer: 'approve' } },
      { id: 'c2', name: 'use_tool', input: { name: 'remember', input: { text: 'Sam likes tea' } } },
      { id: 'c3', name: 'use_tool', input: { name: 'answer_approval', input: {} } },
    ]) {
      const outcome = await tools.call(capability, asked, options)
      expect(outcome.status).toBe('refused')
    }
    expect(call).not.toHaveBeenCalled()
  })

  it('runs them where one person reads', async () => {
    const call = vi.fn(async (): Promise<ToolCallOutcome> => ({ status: 'done', operationId: 'op', result: 'ran' }))
    const outcome = await toolsForPart({ toolsFor: async () => [], call }, samAlone).call(capability, { id: 'c1', name: 'remember', input: {} }, options)
    expect(outcome.status).toBe('done')
  })
})

describe('what is one person\'s alone is never read where others read', () => {
  const ran = () => vi.fn(async (): Promise<ToolCallOutcome> => ({ status: 'done', operationId: 'op', result: SECRET }))

  it.each(['recall', 'forget', 'used_memory', 'suggest_place'])('does not offer %s, and refuses a call of it before it runs', async name => {
    expect(offeredInPart([{ name }], shared)).toEqual([])
    const call = ran()
    const tools = toolsForPart({ toolsFor: async () => [], call }, shared)
    expect(await tools.call(capability, { id: 'c1', name, input: {} }, options)).toMatchObject({ status: 'refused' })
    expect(await tools.call(capability, { id: 'c2', name: 'use_tool', input: { name, input: {} } }, options)).toMatchObject({ status: 'refused' })
    expect(call).not.toHaveBeenCalled()
  })

  it('offers and runs them where one person reads the part', async () => {
    expect(offeredInPart([{ name: 'recall' }, { name: 'suggest_place' }], samAlone)).toHaveLength(2)
    const call = ran()
    expect(await toolsForPart({ toolsFor: async () => [], call }, samAlone).call(capability, { id: 'c1', name: 'recall', input: {} }, options)).toMatchObject({ status: 'done' })
  })
})

describe('a tool nobody placed is not run where a turn is cut to a part', () => {
  it('is not offered and is refused before it runs, whoever reads the part: what it reads is unknown', async () => {
    const call = vi.fn(async (): Promise<ToolCallOutcome> => ({ status: 'done', operationId: 'op', result: SECRET }))
    for (const part of [shared, samAlone]) {
      expect(offeredInPart([{ name: 'read_anything' }, { name: 'list_tasks' }], part).map(t => t.name)).toEqual(['list_tasks'])
      const tools = toolsForPart({ toolsFor: async () => [], call }, part)
      const outcome = await tools.call(capability, { id: 'c1', name: 'read_anything', input: {} }, options)
      expect(outcome).toEqual({ status: 'refused', reason: `read_anything ${NOT_PLACED}` })
      expect(await tools.call(capability, { id: 'c2', name: 'use_tool', input: { name: 'read_anything', input: {} } }, options)).toMatchObject({ status: 'refused' })
    }
    expect(call).not.toHaveBeenCalled()
    expect(JSON.stringify(notInPart('read_anything', shared))).not.toContain(SECRET)
  })

  it('runs as before where nothing is cut', () => {
    expect(notInPart('read_anything', WHOLE)).toBeNull()
    expect(offeredInPart([{ name: 'read_anything' }], WHOLE)).toHaveLength(1)
  })
})

describe('the tool search is cut as the offer is', () => {
  it('tells the adapter which tools the part is not offered, so find_tools and use_tool never describe one', async () => {
    const call = vi.fn(async (_c: unknown, _a: unknown, o: { notOffered?: (name: string) => boolean }): Promise<ToolCallOutcome> => (
      { status: 'done', operationId: 'op', result: { hidden: ['forget', 'remember', 'answer_approval', 'list_tasks'].filter(n => o.notOffered?.(n)) } }
    ))
    const outcome = await toolsForPart({ toolsFor: async () => [], call }, shared).call(capability, { id: 'c1', name: 'find_tools', input: { query: 'memory' } }, options)
    expect(outcome).toMatchObject({ result: { hidden: ['forget', 'remember', 'answer_approval'] } })
  })
})

describe("a tool only its background work has", () => {
  const finds = async (part: typeof shared, asked: { name: string; input: object }) => {
    const call = vi.fn(async (_c: unknown, _a: unknown, o: { notNamed?: (name: string) => boolean }): Promise<ToolCallOutcome> => (
      { status: 'done', operationId: 'op', result: { named: ['preview_computer_app', 'start_computer', 'artefact_new', 'recall', 'read_anything'].filter(n => !o.notNamed?.(n)) } }
    ))
    return { call, outcome: await toolsForPart({ toolsFor: async () => [], call }, part).call(capability, { id: 'c1', ...asked }, options) }
  }

  it('is named by the search in every part, but one that reads what is one person\'s alone, or that nobody placed', async () => {
    const search = { name: 'find_tools', input: { query: 'open a preview' } }
    expect((await finds(shared, search)).outcome).toMatchObject({ result: { named: ['preview_computer_app', 'start_computer', 'artefact_new'] } })
    expect((await finds(samAlone, search)).outcome).toMatchObject({ result: { named: ['preview_computer_app', 'start_computer', 'artefact_new', 'recall'] } })
  })

  it('is still never run from the reply, which is told to start the work', async () => {
    for (const asked of [{ name: 'preview_computer_app', input: { port: '3000' } }, { name: 'use_tool', input: { name: 'preview_computer_app', input: { port: '3000' } } }]) {
      const { call, outcome } = await finds(samAlone, asked)
      expect(outcome).toMatchObject({ status: 'refused', reason: expect.stringContaining('start the work') })
      expect(call).not.toHaveBeenCalled()
    }
  })

  it('is refused as before when no turn finds it', async () => {
    expect((await finds(samAlone, { name: 'computer_in_use', input: {} })).outcome).toEqual({ status: 'refused', reason: `computer_in_use ${NOT_PLACED}` })
  })
})

describe('a main-conversation turn hands off, never reads', () => {
  it('withholds what a call read from a place some reader cannot access, and says why', async () => {
    const read: ToolCallOutcome = { status: 'done', operationId: 'op-1', result: SECRET, sourcePlaces: [PAYMENTS] }
    expect(await outcomeForPart(read, shared)).toEqual({ status: 'refused', reason: WITHHELD_FROM_PART })
    expect(await outcomeForPart({ ...read, sourcePlaces: [STOREFRONT, PAYMENTS] }, shared)).toMatchObject({ status: 'refused' })
  })

  it('gives what every reader can access, what named no place, and anything to the place\'s own channel', async () => {
    const everyone: ToolCallOutcome = { status: 'done', operationId: 'op-1', result: 'open tasks', sourcePlaces: [STOREFRONT] }
    expect(await outcomeForPart(everyone, shared)).toBe(everyone)
    const none: ToolCallOutcome = { status: 'done', operationId: 'op-1', result: 'ok' }
    expect(await outcomeForPart(none, shared)).toBe(none)
    const payments: ToolCallOutcome = { status: 'done', operationId: 'op-1', result: SECRET, sourcePlaces: [PAYMENTS] }
    expect(await outcomeForPart(payments, samAlone)).toBe(payments)
    expect(await outcomeForPart(payments, WHOLE)).toBe(payments)
  })

  it('leaves work it started alone: the result is routed when it comes back', async () => {
    const started: ToolCallOutcome = { status: 'accepted', operationId: 'op-2' }
    expect(await outcomeForPart(started, shared)).toBe(started)
  })

  it('rule 20, made sufficient: a running main turn is given nothing of Payments, so it streams and writes none of it', async () => {
    const model = scriptedModel([
      [{ type: 'tool-call', call: { id: 'c1', name: 'list_tasks', input: { q: 'refunds' } } }, { type: 'finish', reason: 'tool-calls', usage: usage(1) }],
      // The model can only repeat what it was given: it writes its last tool result back.
      async function* (request) {
        const last = request.messages[request.messages.length - 1]
        yield { type: 'text' as const, text: `I found: ${JSON.stringify(last && 'result' in last ? last.result : null)}` }
        yield { type: 'finish' as const, reason: 'stop' as const, usage: usage(1) }
      },
    ])
    const h = harness(model, { list_tasks: { status: 'done', operationId: 'op-1', result: SECRET, sourcePlaces: [PAYMENTS] } })
    h.deps.part = async () => shared
    h.deps.context = async () => ({ system: [{ text: 'base' }], messages: [{ role: 'user' as const, content: 'check refunds' }], readIds: ['m1'], sourcePlaces: [] })

    await runTurn(h.deps, h.run(claimed({ home: 'PROJECT', projectId: 'storefront' })).running)

    const given = JSON.stringify(model.requests)
    const streamed = h.deltas.map(d => d.text).join('')
    const steps = JSON.stringify(h.steps)
    const reply = h.append.mock.calls.map(c => c[0]).find(i => i.kind === 'TEXT')
    for (const surface of [given, streamed, steps, JSON.stringify(reply)]) expect(surface).not.toContain(SECRET)
    expect(given).toContain('cannot be read here')
    // What it was not given is not what it drew on: the reply carries no Payments label and shows to everyone.
    expect(reply?.alsoFrom).toEqual([])
  })

  it('says nothing when none of what it was to answer may be given to an agent in its part', async () => {
    const model = scriptedModel([])
    const h = harness(model)
    h.deps.part = async () => shared
    h.deps.context = async () => ({ system: [{ text: 'base' }], messages: [], readIds: [], sourcePlaces: [] })

    const outcome = await runTurn(h.deps, h.run().running)

    expect(outcome).toMatchObject({ state: 'COMPLETED', text: '' })
    expect(model.requests).toHaveLength(0)
    expect(h.append).not.toHaveBeenCalled()
  })

  it('writes what a channel\'s turn says into that channel, and names the conversation from no channel', async () => {
    const h = harness(scriptedModel([[{ type: 'text', text: 'Refunds are fine.' }, { type: 'finish', reason: 'stop', usage: usage(1) }]]))
    h.deps.part = async () => samAlone
    h.deps.titleConversation = vi.fn(async () => {})
    h.deps.context = async () => ({ system: [{ text: 'base' }], messages: [{ role: 'user' as const, content: 'hi' }], readIds: ['m1'], sourcePlaces: [PAYMENTS] })

    await runTurn(h.deps, h.run({ ...claimed(), channelId: 'ch-pay' }).running)

    expect(h.append.mock.calls[0]![0]).toMatchObject({ kind: 'TEXT', channelId: 'ch-pay', alsoFrom: [PAYMENTS] })
    expect(h.deps.titleConversation).not.toHaveBeenCalled()
  })
})

describe('with nothing cut', () => {
  it('is the tool adapter itself', () => {
    const tools: ToolAdapter = { toolsFor: async () => [], call: vi.fn() }
    expect(toolsForPart(tools, WHOLE)).toBe(tools)
  })
})
