import { describe, it, expect } from 'vitest'
import { accessLevelForClient, clientKnowsSpaceAccess, readProjectAccessLevel, SPACE_ACCESS_SINCE } from '../index.js'

// SR11 (spaces spec S28): a client that does not know `SPACE` shows the project as private, never open.
describe('open to the space, to a client that may not know it (SR11) @SC-2313', () => {
  it('is carried since 1.10', () => {
    expect(SPACE_ACCESS_SINCE).toBe('1.10')
  })

  it.each(['1.9', '1.0', '0.4'])('reads as private to a client on %s, the versions before it', (version) => {
    expect(accessLevelForClient('SPACE', version)).toBe('PRIVATE')
    expect(clientKnowsSpaceAccess(version)).toBe(false)
  })

  it.each(['1.10', '1.11', '2.0'])('is given as it is to a client on %s', (version) => {
    expect(accessLevelForClient('SPACE', version)).toBe('SPACE')
  })

  it('compares versions as numbers, so 1.10 is after 1.9', () => {
    expect(clientKnowsSpaceAccess('1.10')).toBe(true)
    expect(clientKnowsSpaceAccess('1.9')).toBe(false)
  })

  it.each([undefined, null, '', '  '])('is given as it is to hq\'s own pages, which state no version (%j)', (version) => {
    expect(accessLevelForClient('SPACE', version)).toBe('SPACE')
  })

  it('reads as private to a client whose version cannot be read', () => {
    expect(accessLevelForClient('SPACE', 'one.nine')).toBe('PRIVATE')
  })

  it.each(['OPEN', 'PRIVATE'] as const)('leaves %s as it is for every client', (level) => {
    for (const v of ['1.0', '1.9', '1.10', null]) expect(accessLevelForClient(level, v)).toBe(level)
  })

  it('a client on 1.9, which knows only OPEN and PRIVATE, reads SPACE as private', () => {
    expect(readProjectAccessLevel('SPACE', ['OPEN', 'PRIVATE'])).toBe('PRIVATE')
    expect(readProjectAccessLevel('OPEN', ['OPEN', 'PRIVATE'])).toBe('OPEN')
  })

  it('reads any value it does not know as private, never open', () => {
    for (const v of ['SPACE_LATER', '', 'open', 42, null, undefined]) expect(readProjectAccessLevel(v)).toBe('PRIVATE')
    expect(readProjectAccessLevel('SPACE')).toBe('SPACE')
  })
})
