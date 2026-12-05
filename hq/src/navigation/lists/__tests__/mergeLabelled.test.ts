import { describe, it, expect } from 'vitest'
import { mergeLabelled, type ListedItem } from '../listedItem'

const row = (id: string, name: string): ListedItem => ({ id, name, href: `/${id}`, projectKey: id, projectName: name })

describe('Find over rows a place names by a label, not their stored name (places.md L13, walk 044)', () => {
  const own = [row('p0', 'Your space')]

  it('finds the row by the words it shows, never by the stored name', () => {
    expect(mergeLabelled([], own, 'your', null, 10).map(r => r.name)).toEqual(['Your space'])
    expect(mergeLabelled([], own, 'pers', null, 10)).toEqual([])
  })

  it('places it among the stored rows A to Z, keeping their order, at most `limit`', () => {
    const named = [row('a', 'Alpha'), row('z', 'Zulu')]
    expect(mergeLabelled(named, own, 'a', null, 10).map(r => r.id)).toEqual(['a', 'p0', 'z'])
    expect(mergeLabelled(named, own, 'a', null, 2).map(r => r.id)).toEqual(['a', 'p0'])
  })

  it('leaves out what the cursor has passed', () => {
    expect(mergeLabelled([row('z', 'Zulu')], own, 'u', { name: 'Your space', id: 'p0' }, 10).map(r => r.id)).toEqual(['z'])
    expect(mergeLabelled([], own, 'y', { name: 'Alpha', id: 'a' }, 10).map(r => r.id)).toEqual(['p0'])
  })
})
