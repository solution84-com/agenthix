/**
 * Voice and a withheld read (collaboration safeguards, section 8; security rules 15 and 24): a main-conversation turn
 * spoken to whoever holds voice, whose tool read a place some member cannot access, is given nothing of that read
 * (partTools.ts), so what is spoken carries none of it; its reply carries no label of that place, so it stays in the
 * main conversation everyone reads, which is what was spoken.
 */
import { describe, expect, it } from 'vitest'
import { partFilterFrom } from '../../members/parts'
import type { AccessByPerson } from '../../members/rule'
import type { TurnSpeech } from '../../voice/session'
import { runTurn } from '../turn'
import { claimed, harness, scriptedModel, usage } from './turnHarness'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const access: AccessByPerson = new Map([['sam', new Set([STOREFRONT, PAYMENTS])], ['mia', new Set([STOREFRONT])]])
const shared = partFilterFrom(null, access, async () => access)
const SECRET = 'Refund 4411 was paid twice'

function heldVoice() {
  const spoken: string[] = []
  let begun = 0
  const speech: TurnSpeech = {
    text: full => { spoken.push(full) },
    end: (_state, full) => { spoken.push(full); return { text: full, interrupted: false } },
    written: () => undefined,
    hold: () => undefined,
  }
  return { spoken, begun: () => begun, voice: { begin: () => { begun++; return speech } } }
}

describe('a spoken main turn whose read was withheld', () => {
  it('speaks none of it, and its reply stays in the main conversation', async () => {
    const model = scriptedModel([
      [{ type: 'tool-call', call: { id: 'c1', name: 'list_tasks', input: { q: 'refunds' } } }, { type: 'finish', reason: 'tool-calls', usage: usage(1) }],
      // The model can only repeat what it was given: it says its last tool result aloud.
      async function* (request) {
        const last = request.messages[request.messages.length - 1]
        yield { type: 'text' as const, text: `I found: ${JSON.stringify(last && 'result' in last ? last.result : null)}` }
        yield { type: 'finish' as const, reason: 'stop' as const, usage: usage(1) }
      },
    ])
    const h = harness(model, { list_tasks: { status: 'done', operationId: 'op-1', result: SECRET, sourcePlaces: [PAYMENTS] } })
    h.deps.part = async () => shared
    h.deps.context = async () => ({ system: [{ text: 'base' }], messages: [{ role: 'user' as const, content: 'check refunds' }], readIds: ['m1'], sourcePlaces: [] })
    const held = heldVoice()
    h.deps.voice = held.voice

    await runTurn(h.deps, h.run(claimed({ home: 'PROJECT', projectId: 'storefront' })).running)

    expect(held.begun()).toBe(1)
    expect(held.spoken.length).toBeGreaterThan(0)
    expect(held.spoken.join('\n')).not.toContain(SECRET)
    const reply = h.append.mock.calls.map(c => c[0]).find(i => i.kind === 'TEXT')
    expect(reply).toBeDefined()
    expect(JSON.stringify(reply)).not.toContain(SECRET)
    expect(reply?.alsoFrom).toEqual([])
    expect(reply).not.toHaveProperty('channelId')
  })
})
