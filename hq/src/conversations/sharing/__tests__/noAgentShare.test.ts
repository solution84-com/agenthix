/** Share is a person's act (security rule 6): no tool an agent is offered shares, copies or posts into the main conversation. */
import { describe, expect, it } from 'vitest'
import { conversationTools } from '../../work/registry'
import { LEAN_TOOLS } from '../../tools/leanTaskTools'

describe('Share is a person\'s act @SC-2283', () => {
  it('no conversation tool shares', () => {
    const names = [...conversationTools(), ...LEAN_TOOLS].map(t => t.name)
    expect(names.length).toBeGreaterThan(0)
    expect(names.filter(n => /share/i.test(n))).toEqual([])
  })
})
