import { describe, it, expect } from 'vitest'
import { readProjectAccessLevel } from '../index.js'

// SR11 (spaces spec S28): a client that does not know `SPACE` shows the project as private, never open.
describe('open to the space, to a client that may not know it (SR11) @SC-2313', () => {
  it('a client which knows only OPEN and PRIVATE reads SPACE as private', () => {
    expect(readProjectAccessLevel('SPACE', ['OPEN', 'PRIVATE'])).toBe('PRIVATE')
    expect(readProjectAccessLevel('OPEN', ['OPEN', 'PRIVATE'])).toBe('OPEN')
  })

  it('reads any value it does not know as private, never open', () => {
    for (const v of ['SPACE_LATER', '', 'open', 42, null, undefined]) expect(readProjectAccessLevel(v)).toBe('PRIVATE')
    expect(readProjectAccessLevel('SPACE')).toBe('SPACE')
  })
})
