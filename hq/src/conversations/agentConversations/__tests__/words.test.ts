import { describe, expect, it } from 'vitest'
import { wakeInput } from '../words'

const given = (options: string[], words: string | null = null) =>
  wakeInput([{ kind: 'person', answer: { id: 'q1', person: 'Avery', question: 'Which should I fix?', holdsUpWork: true, came: 'answer', options, words } }])

describe('what a person answered, as the run that carries on is told @SC-2660', () => {
  it('names the one option chosen, or each of several on a line of its own', () => {
    expect(given(['The menu'])).toContain('They chose: The menu\n')
    expect(given(['The menu', 'The map, both of them'], 'Today')).toContain('They chose:\n\n- The menu\n- The map, both of them\n\nIn their words:')
    expect(given([], 'Neither')).not.toContain('They chose')
  })
})
