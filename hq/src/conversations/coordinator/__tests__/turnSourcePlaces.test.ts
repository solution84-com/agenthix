/**
 * A reply carries the source places of what hq put in its context and of what its tools read (adr-0206; the unit's
 * collaboration safeguards, section 2, security rule 16), found by hq: never from the agent's words.
 */
import { describe, expect, it } from 'vitest'
import { runTurn } from '../turn'
import { harness, scriptedModel, usage } from './turnHarness'

const contextWith = (sourcePlaces: string[]) => async () => ({
  system: [{ text: 'base', cacheAfter: true }], messages: [{ role: 'user' as const, content: 'hi' }], sourcePlaces,
})

describe("a reply's source places @SC-2279 @SC-2284", () => {
  it("carries its context's places: a plain answer after a place's result is that place's", async () => {
    const h = harness(scriptedModel([[{ type: 'text', text: 'The refunds look fine.' }, { type: 'finish', reason: 'stop', usage: usage(1) }]]))
    h.deps.context = contextWith(['person:u1', 'project:payments'])

    await runTurn(h.deps, h.run().running)

    expect(h.append).toHaveBeenCalledTimes(1)
    expect(h.append.mock.calls[0]![0]).toMatchObject({ role: 'AGENT', kind: 'TEXT', alsoFrom: ['person:u1', 'project:payments'] })
  })

  it('adds the places its tools read, and only from calls that gave it something', async () => {
    const model = scriptedModel([
      [
        { type: 'tool-call', call: { id: 'c1', name: 'list_tasks', input: {} } },
        { type: 'tool-call', call: { id: 'c2', name: 'start_work', input: {} } },
        { type: 'finish', reason: 'tool-calls', usage: usage(1) },
      ],
      [{ type: 'text', text: 'Two are open.' }, { type: 'finish', reason: 'stop', usage: usage(1) }],
    ])
    const h = harness(model, {
      list_tasks: { status: 'done', operationId: 'op-1', result: { tasks: [] }, sourcePlaces: ['project:storefront'] },
      start_work: { status: 'accepted', operationId: 'op-2' },
    })
    h.deps.context = contextWith(['person:u1'])

    await runTurn(h.deps, h.run().running)

    const reply = h.append.mock.calls.map(c => c[0]).find(i => i.kind === 'TEXT')
    expect(reply?.alsoFrom).toEqual(['person:u1', 'project:storefront'])
  })

  it('labels a failed reply the same way, since what it wrote may quote its context', async () => {
    const h = harness(scriptedModel([async function* () { yield { type: 'text' as const, text: 'Part' }; throw new Error('boom') }]))
    h.deps.context = contextWith(['project:payments'])

    await runTurn(h.deps, h.run().running)

    const failed = h.append.mock.calls.map(c => c[0]).find(i => i.kind === 'FAILED')
    expect(failed?.alsoFrom).toEqual(['project:payments'])
  })

  it('names nothing beyond the default when its context carried no place', async () => {
    const h = harness(scriptedModel([[{ type: 'text', text: 'Hello' }, { type: 'finish', reason: 'stop', usage: usage(1) }]]))

    await runTurn(h.deps, h.run().running)

    expect(h.append.mock.calls[0]![0].alsoFrom).toEqual([])
  })
})
