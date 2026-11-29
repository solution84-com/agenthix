import { describe, expect, it } from 'vitest'
import { mentionedHandles } from '../conversationAnswers.js'

describe('mentions in a message', () => {
  it('reads each handle once, lower-cased, in the order written', () => {
    expect(mentionedHandles('@Kernel, can you check this? Then @scout and @kernel again.')).toEqual(['kernel', 'scout'])
    expect(mentionedHandles('@ledger_2 look')).toEqual(['ledger_2'])
  })

  it('leaves out what is not a mention: an email address, a path, a file reference', () => {
    expect(mentionedHandles('mail sam@kernel.dev')).toEqual([])
    expect(mentionedHandles('see files/@kernel/notes.md')).toEqual([])
    expect(mentionedHandles('no mention here')).toEqual([])
    expect(mentionedHandles('@files/reports/q3.pdf and @kernel.dev')).toEqual([])
    expect(mentionedHandles('ask @kernel.')).toEqual(['kernel'])
  })
})
