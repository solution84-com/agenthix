import { describe, it, expect } from 'vitest'
import { LIST_PLACE_KINDS, RECENT_KINDS, PIN_KINDS } from '../index.js'

// Navigation, places.md L12: tasks, artefacts, workspaces, routines and workrooms can be pinned.
describe('what can be pinned', () => {
  it('lists the kinds a place keeps a Recent of, each one that can be pinned', () => {
    expect([...LIST_PLACE_KINDS]).toEqual(['PROJECT', 'BOARD', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM'])
    for (const kind of LIST_PLACE_KINDS) expect(PIN_KINDS).toContain(kind)
  })

  it('keeps a Recent of team spaces too, for the space switcher', () => {
    expect([...RECENT_KINDS]).toEqual([...LIST_PLACE_KINDS, 'SPACE'])
  })
})
