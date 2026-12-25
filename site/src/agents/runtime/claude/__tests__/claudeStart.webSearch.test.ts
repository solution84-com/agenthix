/** A Claude Code run whose agent's tools withhold web search is told why in its instructions (walkthrough finding W2). */
import { describe, expect, it, vi } from 'vitest'
import { webSearchWithheldInstructions } from '@agenthix/core'

vi.mock('../../../../server/siteConfig', () => ({ getAgentFacingSiteUrl: () => 'http://site:4201' }))

import { buildClaudeStart } from '../claudeStart'
import { claudeTestContext } from '../../__tests__/claudeTestContext'

const withSearch = (state: 'always' | 'ask' | 'never') =>
  buildClaudeStart(claudeTestContext({ allowedTools: [{ name: 'web_search', state }] }), null)

describe("a Claude Code run and its agent's web search permission @SC-2156", () => {
  it("at Never: WebSearch is not offered, and the instructions say the agent's tools don't allow it", () => {
    const start = withSearch('never')
    expect(start.options.tools).not.toContain('WebSearch')
    expect(start.options.systemPrompt).toBe(`You are a senior engineer.\n\n${webSearchWithheldInstructions('never')}`)
  })

  it('at Ask and at Always: WebSearch is offered and nothing is added', () => {
    for (const state of ['ask', 'always'] as const) {
      const start = withSearch(state)
      expect(start.options.tools).toContain('WebSearch')
      expect(start.options.systemPrompt).toBe('You are a senior engineer.')
    }
  })

  it('a changed permission starts a new process, since the instructions are read when it starts', () => {
    expect(withSearch('never').fingerprint).not.toBe(withSearch('always').fingerprint)
  })
})
