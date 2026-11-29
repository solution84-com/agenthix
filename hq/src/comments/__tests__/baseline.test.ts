import { describe, expect, it } from 'vitest'
import { forgetBaselines, givenTo, noteGiven, noteShown, shownBy } from '../baseline'

describe('what a run was given, for the move check @SC-2260', () => {
  it('keeps the first fingerprint a run was given, so listing again after its own change does not reset it', () => {
    forgetBaselines()
    noteGiven('run-1', 'c1', 'sha256:old', 1000)
    noteGiven('run-1', 'c1', 'sha256:new', 2000)
    expect(givenTo('run-1', 'c1', 3000)).toBe('sha256:old')
    noteGiven('run-1', 'c1', 'sha256:moved', 4000, true)
    expect(givenTo('run-1', 'c1', 5000)).toBe('sha256:moved')
  })

  it('knows nothing of another run, nor after a day', () => {
    forgetBaselines()
    noteGiven('run-1', 'c1', 'sha256:old', 0)
    noteShown('run-1', 'a1', 0)
    expect(givenTo('run-2', 'c1', 1)).toBeUndefined()
    expect(shownBy('run-2', 'a1', 1)).toBe(false)
    expect(givenTo('run-1', 'c1', 24 * 60 * 60 * 1000)).toBeUndefined()
    expect(shownBy('run-1', 'a1', 1)).toBe(true)
  })
})
