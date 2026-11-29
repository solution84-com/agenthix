import { describe, expect, it } from 'vitest'
import { AGENT_ASK_FAILURES, agentAskFailureOf, agentAskFailureText } from '../agentAsks.js'

describe('why an ask was not answered', () => {
  it('reads a stored reason back, and one this version does not know as a failed run', () => {
    expect(agentAskFailureOf(null)).toBeNull()
    expect(agentAskFailureOf(undefined)).toBeNull()
    expect(agentAskFailureOf('no_model')).toBe('no_model')
    expect(agentAskFailureOf('a reason from a later version')).toBe('run_failed')
  })

  it('says each reason naming only the asked agent, and tells an admin what to do when no model serves it', () => {
    for (const reason of AGENT_ASK_FAILURES) {
      const text = agentAskFailureText(reason, 'Architect')
      expect(text).toContain('Architect')
      expect(text).not.toMatch(/undefined|null/)
    }
    expect(agentAskFailureText('no_model', 'Architect')).toMatch(/no working model.*organisation admin can set one up/)
  })
})
