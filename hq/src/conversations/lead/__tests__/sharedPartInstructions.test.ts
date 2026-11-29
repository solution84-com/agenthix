/**
 * Where more than one person reads the part a turn answers in (the unit's collaboration safeguards, section 3;
 * security rule 18), the turn has no approval tool, no memory tools and no suggest_place, and the lead's instructions
 * describe none of them: a tool named in the instructions and absent from the turn is asked for in vain, or guessed at.
 */
import { describe, expect, it } from 'vitest'
import { systemParts } from '../../coordinator/context'
import { NOT_WHERE_OTHERS_READ } from '../../coordinator/partTools'
import { TOOL_READS } from '../../tools/toolReads'
import { leadBaseInstructions, listeningTurnBlock } from '../instructions'
import { voiceTurnBlock } from '../voiceTurnBlock'

const base = { agentName: 'Kernel', agentRole: null, placeLabel: 'the Storefront project' }
/** Every tool a turn in a part others read is not offered. */
const ABSENT = [...new Set([...NOT_WHERE_OTHERS_READ, ...Object.keys(TOOL_READS).filter(name => TOOL_READS[name] === 'asker')])]
const voice = { spoken: true, adaptiveVoice: true, trailedOff: false, wentOn: false }

describe('the instructions of a turn in a part more than one person reads', () => {
  const shared = [
    leadBaseInstructions({ ...base, othersRead: true }),
    listeningTurnBlock(true, false, null, true),
    voiceTurnBlock({ ...voice, othersRead: true }),
    voiceTurnBlock({ ...voice, listener: true, othersRead: true }),
    systemParts({ ...base, agentInstructions: null, orgInstructions: null, othersRead: true }).map(p => p.text).join('\n'),
  ]

  it('covers the tools the part is not offered', () => {
    expect(ABSENT.sort()).toEqual(['answer_approval', 'forget', 'recall', 'remember', 'suggest_place', 'used_memory'])
  })

  it.each(ABSENT)('name %s nowhere', name => {
    // As a word of its own: "remembered" is no call of `remember`.
    for (const text of shared) expect(text).not.toMatch(new RegExp(`\\b${name}\\b`))
  })

  it('say why nothing is remembered here, and that an okay is answered on its card', () => {
    expect(shared[0]).toMatch(/nothing remembered about any one of them is used\s+or kept here/)
    expect(shared[1]).toMatch(/answered by the person themselves, on its card/)
    expect(shared[2]).toMatch(/A yes said or typed here\s+approves nothing/)
  })

  it('keep everything else: work, places, knowledge', () => {
    expect(shared[0]).toMatch(/Work asked for in two places is two pieces of\s+work/)
    expect(shared[0]).toMatch(/a project admin can assign you in its\s+Members/)
    expect(shared[0]).toContain("goes to that place's Knowledge")
  })
})

describe('the instructions where one person reads', () => {
  it('are word for word what they were', () => {
    const alone = leadBaseInstructions(base)
    expect(leadBaseInstructions({ ...base, othersRead: false })).toBe(alone)
    for (const name of ['recall', 'remember', 'used_memory']) expect(alone).toContain(name)
    // suggest_place is offered to no turn (adr-0207), so no instructions name it.
    expect(alone).not.toContain('suggest_place')
    expect(listeningTurnBlock(true)).toContain('call answer_approval')
    expect(voiceTurnBlock(voice)).toContain('Then call answer_approval.')
  })
})
