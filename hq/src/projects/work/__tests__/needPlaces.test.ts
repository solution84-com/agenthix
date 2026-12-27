import { describe, expect, it } from 'vitest'
import * as reasons from '../../../agents/taskExecutionReasons'
import { NEEDS_ACTION_TYPES } from '../../../notifications/notificationKinds'
import { COULD_NOT_START, NOTICE_PLACES, placeOfNotice, REASON_PLACES } from '../needPlaces'

describe('where each thing that needs someone is shown (N6) @SC-2655', () => {
  it('places every notice that asks for an action, and nothing that isn’t one', () => {
    expect(Object.keys(NOTICE_PLACES).sort()).toEqual([...new Set(NEEDS_ACTION_TYPES)].sort())
    expect(placeOfNotice('a kind nobody placed')).toBe('bell')
  })
  it('places every reason a task is stored with', () => {
    const stored = Object.entries(reasons).flatMap(([name, value]) => (name.endsWith('_REASON') && typeof value === 'string' ? [value] : []))
    expect(stored.length).toBeGreaterThan(10)
    expect(Object.keys(REASON_PLACES).sort()).toEqual([...new Set(stored)].sort())
  })
  it('makes an issue of every start that never happened', () => {
    expect(COULD_NOT_START.map(r => REASON_PLACES[r])).toEqual(COULD_NOT_START.map(() => 'issue'))
  })
})
