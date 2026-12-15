import { describe, it, expect } from 'vitest'
import { memberProjects } from '../placeList'

const row = (over: Record<string, unknown>) => ({ id: 'p', key: 'KEY', name: 'Name', isMember: true, personalOwnerId: null, personalSpace: false, ...over })

describe('the places a conversation can start in', () => {
  it('lists the projects the person is in, their personal projects among them marked Only you, and not their space', () => {
    const rows = memberProjects([
      row({ id: 'a', key: 'AAA', name: 'Website' }),
      row({ id: 'b', key: 'BBB', name: 'Tax return', personalOwnerId: 'u1' }),
      row({ id: 'c', key: 'MY', name: 'My tasks', personalOwnerId: 'u1', personalSpace: true }),
      row({ id: 'd', key: 'DDD', name: 'Not mine', isMember: false }),
      // Their tasks alone are theirs (adr-0231): a conversation there would be refused.
      row({ id: 'e', key: 'EEE', name: 'Planned', myRole: 'PLANNER' }),
      row({ id: 'f', key: 'FFF', name: 'Viewed', myRole: 'VIEWER' }),
    ])
    expect(rows).toEqual([
      { ref: { kind: 'project', key: 'AAA' }, id: 'a', name: 'Website' },
      { ref: { kind: 'project', key: 'BBB' }, id: 'b', name: 'Tax return', onlyYou: true },
    ])
  })
})

describe('matchParts', () => {
  it('splits a name around the first match, whatever its case, and leaves a name with none whole', async () => {
    const { matchParts } = await import('../placeList')
    expect(matchParts('Agenthix Docs', 'hix d')).toEqual({ before: 'Agent', match: 'hix D', after: 'ocs' })
    expect(matchParts('Shop', 'zz')).toEqual({ before: 'Shop', match: '', after: '' })
    expect(matchParts('Shop', '  ')).toEqual({ before: 'Shop', match: '', after: '' })
  })
})
