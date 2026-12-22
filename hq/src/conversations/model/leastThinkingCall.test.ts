import { generateText } from 'ai'
import { describe, expect, it } from 'vitest'
import type { ResolvedAccess } from '../contract'
import { leastThinkingCall } from './leastThinkingCall'

/** The JSON body one call sends, whatever the provider answers. */
async function sent(provider: string, model: string): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {}
  const fetch = (async (_url: unknown, init?: RequestInit) => {
    body = JSON.parse(String(init?.body))
    return new Response('{}', { status: 400 })
  }) as typeof globalThis.fetch
  const access = { provider, model, apiKey: 'k', providerId: 'p' } as unknown as ResolvedAccess
  await generateText({ ...leastThinkingCall(access, fetch), prompt: 'hello', maxRetries: 0 }).catch(() => undefined)
  return body
}

describe('a single call with the least thinking the model takes', () => {
  it.each([
    ['openrouter', 'deepseek/deepseek-test', { reasoning: { effort: 'none' } }],
    ['openai', 'gpt-5.1', { reasoning: { effort: 'none' } }],
    ['anthropic', 'claude-haiku-test', { thinking: { type: 'disabled' } }],
    ['google', 'gemini-2.5-flash', { generationConfig: { thinkingConfig: { thinkingBudget: 0 } } }],
  ])('%s %s', async (provider, model, expected) => {
    expect(await sent(provider, model)).toMatchObject(expected)
  })

  it('sends a model outside the rules no setting', async () => {
    const body = await sent('anthropic', 'claude-opus-test')
    expect(body.model).toBe('claude-opus-test')
    expect(body).not.toHaveProperty('thinking')
  })
})
