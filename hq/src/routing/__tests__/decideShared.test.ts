/**
 * The resolver in a shared conversation (the unit's collaboration spec, *Which model answers*; adr-0218): a person's
 * own plan serves nothing once another person is in the conversation, and each person's own pick answers their
 * messages where the agent's lists allow it, giving way to the agent's own model where they do not.
 */
import { describe, expect, it } from 'vitest'
import type { ResolveRequest } from '@agenthix/core'
import { decide, type Layers, type RouteProvider, type Snapshot } from '../decide'

const anthropic: RouteProvider = { id: 'p-ant', name: 'Anthropic', vendor: 'anthropic', credentialKind: 'api_key', state: 'works', ownerUserId: null }
const openrouter: RouteProvider = { id: 'p-or', name: 'OpenRouter', vendor: 'openrouter', credentialKind: 'api_key', state: 'works', ownerUserId: null }
const sub: RouteProvider = { id: 'p-sub', name: 'Your Claude subscription', vendor: 'anthropic', credentialKind: 'subscription', state: 'works', ownerUserId: 'sam' }

const NONE: Layers = { conversation: null, stt: null, tts: null }
const sonnet = { providerId: 'p-ant', model: 'claude-sonnet-4-5' }
const opus = { providerId: 'p-ant', model: 'claude-opus-4-5' }
const deepseek = { providerId: 'p-or', model: 'deepseek/deepseek-v3.2' }

function snap(over: Partial<Snapshot> = {}): Snapshot {
  return {
    providers: [anthropic, openrouter], org: { ...NONE, conversation: sonnet }, agent: { ...NONE, conversation: opus }, agentName: 'Kernel',
    lists: [], conversationModel: null, billingProfileId: 'bp-default', ...over,
  }
}
const samsSpace: ResolveRequest['place'] = { kind: 'own', userId: 'sam' }
const req = (over: Partial<ResolveRequest> = {}): ResolveRequest => ({ purpose: 'conversation', place: samsSpace, conversationId: 'c1', ...over })

function ok(answer: ReturnType<typeof decide>) {
  if (!answer.ok) throw new Error(`expected a resolution, got ${answer.problem.code}`)
  return answer.resolution
}

describe("a person's own plan once someone else is in the conversation (adr-0218) @SC-2291 @SC-2292", () => {
  const subPick = { providerId: 'p-sub', model: 'claude-opus-4-5' }
  const withSub = (over: Partial<Snapshot> = {}) => snap({ providers: [sub, anthropic, openrouter], ...over })

  it('serves their work in their own space while they alone are in it', () => {
    expect(ok(decide(req({ purpose: 'worker', pick: subPick }), withSub()))).toMatchObject({ basis: 'INCLUDED', model: subPick })
  })

  it('is refused for work there once another person is in it, even a pick of it', () => {
    expect(decide(req({ purpose: 'worker', pick: subPick }), withSub({ othersIn: true })))
      .toMatchObject({ ok: false, problem: { code: 'subscription_outside_own_place' } })
  })

  it("work with nothing picked then runs on the organisation's providers", () => {
    const r = ok(decide(req({ purpose: 'worker' }), withSub({ othersIn: true, agent: { ...NONE, conversation: { providerId: 'p-sub', model: 'claude-opus-4-5' } } })))
    expect(r.model).toEqual(opus)
    expect(r.basis).not.toBe('INCLUDED')
  })
})

describe("each person's own pick (collaboration, Which model answers)", () => {
  it('Automatic: each agent answers on its own model, and nothing fixes it', () => {
    expect(ok(decide(req(), snap()))).toMatchObject({ model: opus, from: 'agent' })
    expect(ok(decide(req(), snap({ agent: null })))).toMatchObject({ model: sonnet, from: 'organisation' })
  })

  it("a person's pick answers their messages, from every agent where the lists allow it", () => {
    expect(ok(decide(req(), snap({ personPick: deepseek })))).toMatchObject({ model: deepseek, from: 'pick' })
  })

  it("an agent whose lists rule the pick out answers on its own model instead, never refused, with no line", () => {
    const lists = [{ mode: 'every' as const, entries: [{ effect: 'never' as const, pattern: 'deepseek/*' }] }]
    const r = ok(decide(req(), snap({ personPick: deepseek, lists })))
    expect(r).toMatchObject({ model: opus, from: 'agent' })
    expect(r.fellBack).toBeUndefined()
  })

  it('a pick no provider reaches any more gives way too', () => {
    expect(ok(decide(req(), snap({ personPick: { providerId: 'p-gone', model: 'x' } })))).toMatchObject({ model: opus, from: 'agent' })
  })

  it("a pick whose provider stops working is the person's to change: refused, with the offer as today", () => {
    const broken = snap({ providers: [anthropic, { ...openrouter, state: 'key_refused' }], personPick: deepseek })
    expect(decide(req(), broken)).toMatchObject({ ok: false, problem: { code: 'provider_not_working' } })
  })

  it("work their message starts takes their pick first, falling through as the conversation's model does", () => {
    expect(ok(decide(req({ purpose: 'worker' }), snap({ personPick: deepseek })))).toMatchObject({ model: deepseek, from: 'pick' })
    const lists = [{ mode: 'every' as const, entries: [{ effect: 'never' as const, pattern: 'deepseek/*' }] }]
    expect(ok(decide(req({ purpose: 'worker' }), snap({ personPick: deepseek, lists })))).toMatchObject({ model: opus, from: 'agent' })
  })
})
