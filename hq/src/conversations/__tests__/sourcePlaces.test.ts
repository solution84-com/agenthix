/** The one helper that makes and reads a place's stored value (adr-0206; the unit's collaboration records). */
import { describe, expect, it } from 'vitest'
import { boundaryPlace, homePlace, parsePlace, personPlace, placeValue, placeValues, projectPlace, tasksPlace, unionPlaces } from '../sourcePlaces'
import { seesRecord, showsInMain } from '../members/rule'
import { asConversationPlace } from '../placesUsed'
import { prunedLedger } from '../placeErasure'
import { ledgerSources } from '../coordinator/contextPlaces'
import type { LedgerEntry } from '../../shared/conversations/protocol'

describe('a place as a stored value @SC-2279', () => {
  it('is project:<id> or person:<id>, and reads back as it was written', () => {
    expect(projectPlace('p1')).toBe('project:p1')
    expect(personPlace('u1')).toBe('person:u1')
    expect(parsePlace('project:p1')).toEqual({ kind: 'project', id: 'p1' })
    expect(parsePlace(placeValue({ kind: 'person', id: 'u-2' }))).toEqual({ kind: 'person', id: 'u-2' })
  })

  it('is nothing for any other text, the organisation included', () => {
    for (const bad of ['', 'project:', ':p1', 'org:org', 'user:u1', 'p1']) expect(parsePlace(bad)).toBeNull()
    expect(() => placeValue({ kind: 'project', id: '' })).toThrow()
  })

  it("is a project's tasks apart from its work", () => {
    expect(tasksPlace('p1')).toBe('tasks:p1')
    expect(parsePlace('tasks:p1')).toEqual({ kind: 'tasks', id: 'p1' })
    expect(asConversationPlace('tasks:p1')).toBeNull()
  })

  it('joins sets once each, in a stable order, and keeps a mark it does not know, which hides the record from everyone', () => {
    const marks = unionPlaces(['project:b', 'person:u1'], null, ['project:b', 'later:x'], undefined, ['project:a'])
    expect(marks).toEqual(['later:x', 'person:u1', 'project:a', 'project:b'])
    expect(seesRecord({ sourcePlaces: marks }, new Set(marks))).toBe(false)
    expect(showsInMain(marks, new Map([['u1', new Set(marks)]]))).toBe(false)
  })
})

describe('the places hq writes', () => {
  it("names a conversation's home: its opener's space, its project, or its task's project", () => {
    expect(homePlace({ home: 'PERSON', projectId: null, openedById: 'u1' })).toBe('person:u1')
    expect(homePlace({ home: 'PERSON', projectId: 'p9', openedById: 'u1' })).toBe('person:u1')
    expect(homePlace({ home: 'PROJECT', projectId: 'p1', openedById: 'u1' })).toBe('project:p1')
    expect(homePlace({ home: 'TASK', projectId: 'p2', openedById: 'u1' })).toBe('project:p2')
    expect(() => homePlace({ home: 'PROJECT', projectId: null, openedById: 'u1' })).toThrow()
  })

  it("names an operation's boundary, a user's being their own space, and none when it names none", () => {
    expect(boundaryPlace('project', 'p1')).toBe('project:p1')
    expect(boundaryPlace('user', 'u1')).toBe('person:u1')
    expect(boundaryPlace(null, null)).toBeNull()
    expect(boundaryPlace('project', null)).toBeNull()
  })

  it('names the places a deletion takes', () => {
    expect(placeValues([{ type: 'user', id: 'u1' }, { type: 'project', id: 'p1' }])).toEqual(['person:u1', 'project:p1', 'tasks:p1'])
  })
})

const entry = (id: string, more: Partial<LedgerEntry>): LedgerEntry => ({ id, kind: 'decision', text: id, at: '2026-11-25T00:00:00Z', ...more })

describe('the ledger, when a place goes', () => {
  it('loses the entries that came from a deleted record, and keeps the rest', () => {
    const ledger = [entry('a', { operationId: 'op-gone' }), entry('b', { sourceSeq: 4 }), entry('c', { sourceSeq: 5 }), entry('d', {})]
    const kept = prunedLedger(ledger, { operationIds: new Set(['op-gone']), seqs: new Set([4]) })
    expect(kept?.map(e => e.id)).toEqual(['c', 'd'])
  })

  it('is left alone when nothing of it went', () => {
    expect(prunedLedger([entry('a', { sourceSeq: 1 })], { operationIds: new Set(), seqs: new Set([2]) })).toBeNull()
    expect(prunedLedger('not a ledger', { operationIds: new Set(), seqs: new Set() })).toBeNull()
  })

  it("is read for the sources of the latest segment's head, which a turn's context shows", () => {
    // Each fold has its own span: the head shown is that of the latest span's segments.
    let span = 0
    const segment = (ledgerHead: LedgerEntry[]) => ({ id: 's', firstSeq: ++span, lastSeq: ++span, firstAt: '', lastAt: '', brief: '', summary: '', ledgerHead })
    expect(ledgerSources([
      segment([entry('old', { operationId: 'op-old' })]),
      segment([entry('a', { operationId: 'op-1' }), entry('b', { sourceSeq: 3 }), entry('c', { operationId: 'op-1', sourceSeq: 3 })]),
    ])).toEqual({ operationIds: ['op-1'], seqs: [3], places: [] })
    expect(ledgerSources([])).toEqual({ operationIds: [], seqs: [], places: [] })
  })
})

describe("a conversation tool's answer", () => {
  it('adds what it read through the control plane to the places it named, and leaves anything but an answer alone', async () => {
    const { withPlacesRead } = await import('../placesRead')
    expect(withPlacesRead({ result: { status: 'done', operationId: 't', result: 1, sourcePlaces: ['project:b'] }, read: ['project:a'] }))
      .toEqual({ status: 'done', operationId: 't', result: 1, sourcePlaces: ['project:a', 'project:b'] })
    expect(withPlacesRead({ result: { status: 'done', operationId: 't', result: 1 }, read: [] })).toEqual({ status: 'done', operationId: 't', result: 1 })
    expect(withPlacesRead({ result: { status: 'accepted', operationId: 'op' }, read: ['project:a'] })).toEqual({ status: 'accepted', operationId: 'op' })
  })
})
