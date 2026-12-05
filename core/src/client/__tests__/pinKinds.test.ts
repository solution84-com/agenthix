import { describe, it, expect } from 'vitest'
import { CLIENT_PROTOCOL_VERSION, LIST_PLACE_KINDS, RECENT_KINDS, PIN_KINDS, PIN_KINDS_SINCE, clientKnowsPinKind } from '../index.js'

// Navigation, places.md L12: tasks, artefacts, workspaces, routines and workrooms can be pinned since 1.11; a client on
// an earlier version is sent no pin of a kind it does not know.
describe('which pins a client is sent, by the version it stated', () => {
  const ADDED = ['TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM'] as const

  it('carries the new kinds since 1.11, the client protocol now', () => {
    expect(CLIENT_PROTOCOL_VERSION).toBe('1.11')
    for (const kind of ADDED) {
      expect(PIN_KINDS).toContain(kind)
      expect(PIN_KINDS_SINCE[kind]).toBe('1.11')
    }
    expect(PIN_KINDS_SINCE.SPACE).toBe('1.10')
  })

  it.each(ADDED)('sends %s to 1.11 and later, and to hq\'s own pages, never to 1.10', (kind) => {
    for (const v of ['1.11', '1.12', '2.0', null, undefined, '']) expect(clientKnowsPinKind(kind, v)).toBe(true)
    for (const v of ['1.10', '1.9', '1.0', 'one.ten']) expect(clientKnowsPinKind(kind, v)).toBe(false)
  })

  it('sends SPACE from 1.10, and the first kinds to every client', () => {
    expect(clientKnowsPinKind('SPACE', '1.10')).toBe(true)
    expect(clientKnowsPinKind('SPACE', '1.9')).toBe(false)
    for (const kind of ['PROJECT', 'BOARD', 'AGENT'] as const) expect(clientKnowsPinKind(kind, '1.0')).toBe(true)
  })

  it('lists the kinds a place keeps a Recent of, each one that can be pinned', () => {
    expect([...LIST_PLACE_KINDS]).toEqual(['PROJECT', 'BOARD', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM'])
    for (const kind of LIST_PLACE_KINDS) expect(PIN_KINDS).toContain(kind)
  })

  it('keeps a Recent of team spaces too, for the space switcher', () => {
    expect([...RECENT_KINDS]).toEqual([...LIST_PLACE_KINDS, 'SPACE'])
  })
})
