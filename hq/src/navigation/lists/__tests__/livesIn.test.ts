import { describe, it, expect } from 'vitest'
import { artefactLivesIn, WORKSPACE_LIVES_IN } from '../listedItem'

describe('where an item in no project lives (places.md L11)', () => {
  it('a workspace of one\'s own is Chat\'s', () => {
    expect(WORKSPACE_LIVES_IN).toBe('Chat')
  })

  it('an artefact is the conversation it came from', () => {
    expect(artefactLivesIn({ conversationTitle: 'Q4 numbers', place: { kind: 'space' } })).toBe('Q4 numbers')
  })

  it('an artefact of an untitled conversation names the place Your artefacts gives it', () => {
    expect(artefactLivesIn({ conversationTitle: null, place: { kind: 'space' } })).toBe('Your space')
    expect(artefactLivesIn({ conversationTitle: '  ', place: { kind: 'project', name: 'A project you left' } })).toBe('A project you left')
  })
})
