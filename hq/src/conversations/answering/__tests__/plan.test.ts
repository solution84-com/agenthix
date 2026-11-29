/** When agents answer (the unit's collaboration spec, section 7): the decision, and the lead's answer read strictly. */
import { describe, expect, it } from 'vitest'
import { planAnswer, readLeadVerdict, type AnsweringAgent } from '../plan'
import { leadInstructions } from '../lead'

const kernel: AnsweringAgent = { id: 'a-kernel', name: 'Kernel', handle: 'kernel', role: 'Engineer' }
const scout: AnsweringAgent = { id: 'a-scout', name: 'Scout', handle: 'scout', role: 'Researcher' }
const facts = (over: Partial<Parameters<typeof planAnswer>[0]> = {}) => ({ agents: [kernel, scout], mentioned: [], readers: 2, onlyWhenMentioned: false, ...over })

describe('who answers @SC-2278', () => {
  it('a mention goes straight to the agents named, in order, and the lead stays out', () => {
    expect(planAnswer(facts({ mentioned: ['a-scout', 'a-kernel'] }))).toEqual({ kind: 'agents', ids: ['a-scout', 'a-kernel'] })
    expect(planAnswer(facts({ mentioned: ['a-scout'], onlyWhenMentioned: true }))).toEqual({ kind: 'agents', ids: ['a-scout'] })
  })

  it('where one person reads the part, the conversation’s own agent answers, as today', () => {
    expect(planAnswer(facts({ readers: 1 }))).toEqual({ kind: 'agents', ids: ['a-kernel'] })
    expect(planAnswer(facts({ readers: 1, onlyWhenMentioned: true }))).toEqual({ kind: 'agents', ids: ['a-kernel'] })
  })

  it('where several read, the lead decides; with “only when mentioned” on, nobody answers', () => {
    expect(planAnswer(facts())).toEqual({ kind: 'lead' })
    expect(planAnswer(facts({ onlyWhenMentioned: true }))).toEqual({ kind: 'none' })
  })

  it('a conversation of people only: nothing answers and no model is called', () => {
    expect(planAnswer(facts({ agents: [], mentioned: [], readers: 1 }))).toEqual({ kind: 'none' })
  })
})

describe("the lead's answer", () => {
  it('none, one or several of the conversation’s agents, by handle', () => {
    expect(readLeadVerdict('{"answer": []}', [kernel, scout])).toEqual({ kind: 'agents', ids: [] })
    expect(readLeadVerdict('Sure: {"answer": ["kernel"]}', [kernel, scout])).toEqual({ kind: 'agents', ids: ['a-kernel'] })
    expect(readLeadVerdict('{"answer": ["@Scout", "kernel", "scout"]}', [kernel, scout])).toEqual({ kind: 'agents', ids: ['a-scout', 'a-kernel'] })
  })

  it('one short line asking', () => {
    expect(readLeadVerdict('{"ask": "Want me to look into that?"}', [kernel])).toEqual({ kind: 'ask', line: 'Want me to look into that?' })
  })

  it('anything else is not read: an agent not in the conversation, two lines, garbage', () => {
    expect(readLeadVerdict('{"answer": ["ledger"]}', [kernel, scout])).toBeNull()
    expect(readLeadVerdict('{"ask": "one\\ntwo"}', [kernel])).toBeNull()
    expect(readLeadVerdict('{"ask": "x", "answer": ["kernel"]}', [kernel])).toBeNull()
    expect(readLeadVerdict(`{"ask": "${'a'.repeat(201)}"}`, [kernel])).toBeNull()
    expect(readLeadVerdict('no', [kernel])).toBeNull()
    expect(readLeadVerdict('{"answer": "kernel"}', [kernel])).toBeNull()
  })

  it('its instructions name the agents and nothing of the conversation', () => {
    const text = leadInstructions([kernel, scout])
    expect(text).toContain('@kernel: Kernel, Engineer')
    expect(text).toContain('@scout: Scout, Researcher')
  })
})
