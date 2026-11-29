/** Every answer shows the model that wrote it (the unit's collaboration spec, *Which model answers*): kept on its body. */
import { describe, expect, it } from 'vitest'
import { runTurn } from '../turn'
import { access, harness, scriptedModel, usage } from './turnHarness'

describe("a reply's model @SC-2291", () => {
  it('is carried on the reply’s body, as the turn was given it', async () => {
    const h = harness(scriptedModel([[{ type: 'text', text: 'Done' }, { type: 'finish', reason: 'stop', usage: usage(1) }]]))
    h.deps.answerModel = async (_c, given) => (given.model === access.model ? 'Claude Sonnet 5 · via Anthropic' : null)
    await runTurn(h.deps, h.run().running)
    expect(h.stored[0]).toMatchObject({ kind: 'TEXT', body: { text: 'Done', model: 'Claude Sonnet 5 · via Anthropic' } })
  })

  it('a failed reply carries it too; with none given (the flag off), the body is as before', async () => {
    const failing = harness(scriptedModel([]))
    failing.deps.answerModel = async () => 'Claude Sonnet 5 · via Anthropic'
    await runTurn(failing.deps, failing.run().running)
    expect(failing.stored.at(-1)).toMatchObject({ kind: 'FAILED', body: { model: 'Claude Sonnet 5 · via Anthropic' } })

    const off = harness(scriptedModel([[{ type: 'text', text: 'Done' }, { type: 'finish', reason: 'stop', usage: usage(1) }]]))
    await runTurn(off.deps, off.run().running)
    expect(off.stored[0]!.body).toEqual({ text: 'Done' })
  })
})
