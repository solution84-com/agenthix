import { describe, it, expect } from 'vitest'
import { LIST_PLACE_PAGE_DEFAULT, LIST_PLACE_PAGE_MAX } from '@agenthix/core'
import {
  BadListArgs, FIND_TEXT_MAX, findCursor, readFindCursor, readFindText, readItemId, readKind, readLimit, readRecentCursor, recentCursor,
} from '../listCursor'
import { byNameThenId, findInRows, placeBase, type ListedItem } from '../listedItem'
import { builtInBoardId, readBuiltInBoardId } from '../builtInBoards'

describe('a list panel\'s cursors', () => {
  it('reads back the Recent cursor it gave, by when the row was opened and its item', () => {
    const after = { openedAt: new Date('2026-12-04T09:30:00.000Z'), itemId: 'b-2' }
    expect(readRecentCursor(recentCursor(after))).toEqual(after)
  })

  it('reads back the Find cursor it gave, by name and id', () => {
    const after = { name: 'Sprint 4 — Café', id: 'x1' }
    expect(readFindCursor(findCursor(after))).toEqual(after)
  })

  it('starts at the top with no cursor', () => {
    expect(readRecentCursor(undefined)).toBeNull()
    expect(readFindCursor(null)).toBeNull()
  })

  it.each(['not base64 at all!', Buffer.from('{"a":1}').toString('base64url'), Buffer.from('["not a date","x"]').toString('base64url'), Buffer.from('[1,2]').toString('base64url')])(
    'refuses a cursor it did not give (%s), rather than starting again', (cursor) => {
      expect(() => readRecentCursor(cursor)).toThrow(BadListArgs)
    })

  it('refuses a Find cursor of the wrong shape', () => {
    expect(() => readFindCursor(Buffer.from('["only one"]').toString('base64url'))).toThrow(BadListArgs)
  })
})

describe('what a caller may ask', () => {
  it('takes each kind a place keeps, team spaces included, and nothing else', () => {
    for (const kind of ['PROJECT', 'BOARD', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM', 'SPACE']) expect(readKind(kind)).toBe(kind)
    for (const kind of ['AGENT', 'project', '', null, 3]) expect(() => readKind(kind)).toThrow(BadListArgs)
  })

  it('gives a page its default length, and holds it to the most allowed', () => {
    expect(readLimit(undefined)).toBe(LIST_PLACE_PAGE_DEFAULT)
    expect(readLimit(3)).toBe(3)
    expect(readLimit(10_000)).toBe(LIST_PLACE_PAGE_MAX)
    for (const bad of [0, -1, 2.5, '3']) expect(() => readLimit(bad)).toThrow(BadListArgs)
  })

  it('takes Find\'s text trimmed, never empty, never past its length', () => {
    expect(readFindText('  sprint ')).toBe('sprint')
    for (const bad of ['', '   ', 'x'.repeat(FIND_TEXT_MAX + 1), undefined]) expect(() => readFindText(bad)).toThrow(BadListArgs)
  })

  it('needs an item id', () => {
    expect(readItemId('abc')).toBe('abc')
    for (const bad of ['', undefined, 7, 'x'.repeat(129)]) expect(() => readItemId(bad)).toThrow(BadListArgs)
  })
})

const row = (id: string, name: string): ListedItem => ({ id, name, href: `/x/${id}`, projectKey: null, projectName: null })

describe('Find over rows already read (artefacts, workspaces)', () => {
  const rows = [row('3', 'beta notes'), row('1', 'Alpha plan'), row('2', 'alpha plan'), row('4', 'Gamma')]

  it('matches whatever the case, A to Z, then by id where two share a name', () => {
    expect(findInRows(rows, 'ALPHA', null, 10).map(r => r.id)).toEqual(
      [...rows].filter(r => /alpha/i.test(r.name)).sort(byNameThenId).map(r => r.id))
    expect(findInRows(rows, 'a', null, 10).map(r => r.name.toLowerCase())).toEqual(['alpha plan', 'alpha plan', 'beta notes', 'gamma'])
  })

  it('pages from its cursor without repeating or skipping a row', () => {
    const first = findInRows(rows, 'a', null, 2)
    const last = first[first.length - 1]!
    const next = findInRows(rows, 'a', { name: last.name, id: last.id }, 2)
    expect([...first, ...next].map(r => r.id).sort()).toEqual(['1', '2', '3', '4'])
  })
})

describe('where a project-held item opens', () => {
  it('opens Your space\'s under its own address, any other under its project', () => {
    expect(placeBase({ key: 'FOPS', personalSpace: false })).toBe('/projects/FOPS')
    expect(placeBase({ key: 'ME1', personalSpace: true })).toBe('/space')
  })
})

describe('a built-in board\'s item id', () => {
  it('is its project\'s id and its key, and reads back to both', () => {
    const id = builtInBoardId('9f1c-project', 'state')
    expect(id).toBe('9f1c-project:state')
    expect(readBuiltInBoardId(id)).toMatchObject({ projectId: '9f1c-project', board: { key: 'state', name: 'Task state' } })
    expect(readBuiltInBoardId('9f1c-project:execution')?.board.name).toBe('Execution')
  })

  it('is not a saved board\'s id, nor a key that is no built-in board', () => {
    expect(readBuiltInBoardId('2b8f0c7e-1d1a-4c55-9a0e-6f0b8d1e2a3c')).toBeNull()
    expect(readBuiltInBoardId('9f1c-project:nope')).toBeNull()
    expect(readBuiltInBoardId(':state')).toBeNull()
  })
})
