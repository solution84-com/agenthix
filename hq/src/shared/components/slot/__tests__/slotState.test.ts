import { describe, expect, it } from 'vitest'
import {
  DOCKED_KEY, EMPTY_SLOT, OLD_HIDDEN_KEY, dockedPlace, floatingPlace, leavesRoom, readDockedChoice, slotReducer, writeDockedChoice,
} from '../slotState'

function memoryStore(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
}

describe('docked or floating, kept in the browser (P7, T7)', () => {
  it('starts docked in a fresh browser, and writes that as the slot’s choice', () => {
    const store = memoryStore()
    expect(readDockedChoice(store)).toBe(true)
    expect(store.data.get(DOCKED_KEY)).toBe('1')
  })

  it('starts floating where today’s menu was hidden, reads that once and replaces it', () => {
    const store = memoryStore({ [OLD_HIDDEN_KEY]: '1' })
    expect(readDockedChoice(store)).toBe(false)
    expect(store.data.get(DOCKED_KEY)).toBe('0')
    expect(store.data.has(OLD_HIDDEN_KEY)).toBe(false)
  })

  it('keeps either choice across a reload, whatever an old key says', () => {
    const store = memoryStore({ [OLD_HIDDEN_KEY]: '1' })
    readDockedChoice(store)
    writeDockedChoice(store, true)
    store.setItem(OLD_HIDDEN_KEY, '1')
    expect(readDockedChoice(store)).toBe(true)
    writeDockedChoice(store, false)
    expect(readDockedChoice(store)).toBe(false)
  })
})

describe('room for a docked panel (P14, T9)', () => {
  it('stays docked while the main view keeps 600 px, and floats when it would be narrower', () => {
    // 1280 px window, 56 px rail, 400 px dock: 824 px for the main view and the panel, 600 px left with it docked.
    expect(leavesRoom(824, false)).toBe(true)
    expect(leavesRoom(600, true)).toBe(true)
    expect(leavesRoom(599, true)).toBe(false)
    expect(leavesRoom(823, false)).toBe(false)
    // 1440 px window, same dock: 760 px with it docked.
    expect(leavesRoom(760, true)).toBe(true)
    expect(leavesRoom(984, false)).toBe(true)
  })

  it('does not flap as the panel comes and goes', () => {
    // Docked at 590 px: it floats, the main view grows by the panel, and it still would be 590 px docked.
    expect(leavesRoom(590, true)).toBe(false)
    expect(leavesRoom(590 + 224, false)).toBe(false)
  })

  it('leaves room when nothing can be measured', () => {
    expect(leavesRoom(null, false)).toBe(true)
    expect(leavesRoom(0, true)).toBe(true)
  })
})

describe('the slot’s choices (P5–P10)', () => {
  it('a rest floats a place’s panel, and leaving closes only a rested one', () => {
    let s = slotReducer(EMPTY_SLOT, { type: 'hover', place: 'spaces', docked: false })
    expect(floatingPlace(s, null)).toBe('spaces')
    expect(slotReducer(s, { type: 'leave' }).floating).toBeNull()
    s = slotReducer(EMPTY_SLOT, { type: 'press', place: 'spaces', docked: false })
    expect(slotReducer(s, { type: 'leave' }).floating).toEqual({ place: 'spaces', how: 'press' })
    expect(slotReducer(s, { type: 'dismiss' }).floating).toBeNull()
  })

  it('docked: a rest on another place floats nothing over the docked one (P8)', () => {
    const docked = { chosen: 'spaces', floating: null }
    const rested = slotReducer(docked, { type: 'hover', place: 'projects', docked: true })
    expect(rested).toBe(docked)
    expect(floatingPlace(rested, 'spaces')).toBeNull()
    expect(dockedPlace(rested, true)).toBe('spaces')
  })

  it('docked with nothing in sight (Home, Chat, nothing chosen): a rest floats nothing either (P8)', () => {
    expect(slotReducer(EMPTY_SLOT, { type: 'hover', place: 'projects', docked: true })).toBe(EMPTY_SLOT)
  })

  it('docked: the keyboard opening another place swaps the docked panel, floating nothing (P7a, P8, P11)', () => {
    const s = slotReducer({ chosen: 'spaces', floating: null }, { type: 'openAlone', place: 'projects', docked: true })
    expect(s).toEqual({ chosen: 'projects', floating: null })
  })

  it('docked: a press on another place replaces the docked panel, still docked (P7a)', () => {
    const s = slotReducer({ chosen: 'spaces', floating: null }, { type: 'press', place: 'projects', docked: true })
    expect(s).toEqual({ chosen: 'projects', floating: null })
  })

  it('a page with a place follows it; one without keeps the place chosen (R2)', () => {
    const s = { chosen: 'spaces', floating: null }
    expect(slotReducer(s, { type: 'follow', place: 'projects' }).chosen).toBe('projects')
    expect(slotReducer(s, { type: 'follow', place: null })).toBe(s)
  })

  it('with nothing chosen, nothing is docked: the rail at rest shows no panel', () => {
    expect(dockedPlace(EMPTY_SLOT, true)).toBeNull()
    expect(dockedPlace({ chosen: 'spaces', floating: null }, true)).toBe('spaces')
    expect(dockedPlace({ chosen: 'spaces', floating: null }, false)).toBeNull()
  })

  it('letting a docked panel float keeps it in sight until dismissed', () => {
    const s = slotReducer({ chosen: 'spaces', floating: null }, { type: 'undock', place: 'spaces' })
    expect(floatingPlace(s, null)).toBe('spaces')
    expect(slotReducer(s, { type: 'leave' }).floating).not.toBeNull()
  })
})
