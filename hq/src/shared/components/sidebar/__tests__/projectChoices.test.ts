// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { findProjects, movedProjectPin, pinnedProjectIds, projectAt, projectGroups, splitPinned } from '../projectChoices'

const p = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, key: id.toUpperCase(), name, isMember: true, ...extra })
const projects = [p('web', 'Website relaunch'), p('agx', 'Agenthix'), p('cus', 'Customer research'), p('out', 'Not mine', { isMember: false }), p('me', 'Your space', { personalSpace: true })]
const pins = [
  { id: 'pin-c', kind: 'PROJECT', itemId: 'cus' },
  { id: 'pin-b', kind: 'BOARD', itemId: 'b1' },
  { id: 'pin-w', kind: 'PROJECT', itemId: 'web' },
  { id: 'pin-a', kind: 'AGENT', itemId: 'a1' },
]

describe('pinned projects first', () => {
  it('reads only the project pins, in their order', () => {
    expect(pinnedProjectIds(pins)).toEqual(['cus', 'web'])
  })

  it('splits rows into the pinned, in the pins’ order, and the rest, in the order given', () => {
    const { pinned, rest } = splitPinned(projects, ['cus', 'gone', 'web'])
    expect(pinned.map((r) => r.id)).toEqual(['cus', 'web'])
    expect(rest.map((r) => r.id)).toEqual(['agx', 'out', 'me'])
  })
})

describe('Find a project: Pinned then Recent, as the space switcher', () => {
  it('Pinned: the projects pinned, in the pins’ order; Recent: the last three opened, most recent first, never a pinned one', () => {
    const more = [...projects, p('a', 'Alpha'), p('b', 'Beta')]
    const { pinned, recent, yours } = projectGroups(more, pins, ['web', 'a', 'out', 'b', 'agx'])
    expect(pinned.map((r) => r.name)).toEqual(['Customer research', 'Website relaunch'])
    expect(recent.map((r) => r.name)).toEqual(['Alpha', 'Not mine', 'Beta'])
    expect(yours).toEqual([])
  })

  it('names only what the server lists: a pin or a project opened that is not listed is kept and unshown', () => {
    const { pinned, recent } = projectGroups(projects, [{ kind: 'PROJECT', itemId: 'gone' }], ['gone', 'agx'])
    expect(pinned).toEqual([])
    expect(recent.map((r) => r.name)).toEqual(['Agenthix'])
  })

  it('with nothing pinned or opened: Your projects, the ones you are in, A–Z, a closed one last; none you are not in', () => {
    const rows = [...projects, p('old', 'Archive', { closedAt: '2026-11-01' })]
    const { pinned, recent, yours } = projectGroups(rows, [], [])
    expect(pinned).toEqual([])
    expect(recent).toEqual([])
    expect(yours.map((r) => r.name)).toEqual(['Agenthix', 'Customer research', 'Website relaunch', 'Your space', 'Archive'])
  })

  it('Your space’s own project is never pinned and never recent', () => {
    const { pinned, recent } = projectGroups(projects, [{ kind: 'PROJECT', itemId: 'me' }], ['me'])
    expect(pinned).toEqual([])
    expect(recent).toEqual([])
  })

  it('the search lists every project you can see whose name holds the words, in one list A–Z, whatever the case', () => {
    expect(findProjects(projects, '  RE ').map((r) => r.name)).toEqual(['Customer research', 'Website relaunch'])
    expect(findProjects(projects, 'n').map((r) => r.name)).toEqual(['Agenthix', 'Not mine', 'Website relaunch'])
  })

  it('waits with Your projects until HQ’s record is read (null), then falls back as for a person who opened nothing', () => {
    const mine = [{ id: 'a', key: 'A', name: 'Alpha', isMember: true }]
    expect(projectGroups(mine, [], null).yours).toEqual([])
    expect(projectGroups(mine, [], []).yours).toEqual(mine)
  })

  it('lands on the same section of the project chosen, Overview at its own address', () => {
    expect(projectAt('WEB', 'boards')).toBe('/projects/WEB?tool=boards')
    expect(projectAt('WEB', 'overview')).toBe('/projects/WEB')
    expect(projectAt('WEB', null)).toBe('/projects/WEB')
  })
})

describe('reordering pinned projects', () => {
  it('moves a project among the pinned projects, the other pins keeping their places', () => {
    expect(movedProjectPin(pins, 'web', -1)).toEqual(['pin-w', 'pin-c', 'pin-b', 'pin-a'])
    expect(movedProjectPin(pins, 'cus', 1)).toEqual(['pin-b', 'pin-w', 'pin-c', 'pin-a'])
  })

  it('cannot move the first earlier, the last later, or a project that is not pinned', () => {
    expect(movedProjectPin(pins, 'cus', -1)).toBeNull()
    expect(movedProjectPin(pins, 'web', 1)).toBeNull()
    expect(movedProjectPin(pins, 'agx', 1)).toBeNull()
  })
})
