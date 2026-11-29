import { describe, expect, it } from 'vitest'
import {
  ARTEFACT_PAGE_GUARD_SCRIPT, ARTEFACT_PAGE_PICK_MESSAGE, ARTEFACT_PAGE_PICK_SCRIPT, ARTEFACT_PAGE_PICKING_MESSAGE,
  ARTEFACT_PAGE_POINTING_MESSAGE, ARTEFACT_WRAPPER_SCRIPT, pagePickingMessage, readPagePickMessage, readPagePointingMessage,
} from '../index.js'

describe("a page's pick @SC-2255", () => {
  it('is an element or an area, with only its own fields, words and states dropped', () => {
    expect(readPagePickMessage({ type: ARTEFACT_PAGE_PICK_MESSAGE, says: 'x', part: { kind: 'element', element: 'html > h1:nth-of-type(1)', text: 'Hi', says: 'injected', state: 'resolved' } }))
      .toEqual({ kind: 'element', element: 'html > h1:nth-of-type(1)', text: 'Hi' })
    expect(readPagePickMessage({ type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'area', area: [0.1, 0.1, 0.5, 0.5], words: 'x' } }))
      .toEqual({ kind: 'area', area: [0.1, 0.1, 0.5, 0.5] })
    expect(readPagePickMessage({ type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'lines', lines: [1, 1], text: 'x' } })).toBeNull()
    expect(readPagePickMessage({ type: 'other', part: { kind: 'area', area: [0, 0, 1, 1] } })).toBeNull()
    expect(readPagePickMessage({ type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'area', area: [0.5, 0, 0.6, 1] } })).toBeNull()
  })

  it('is told to the wrapper as a flag alone', () => {
    expect(pagePickingMessage(true)).toEqual({ type: ARTEFACT_PAGE_PICKING_MESSAGE, picking: true })
  })

  it("runs in the page ahead of the guard's link handler", () => {
    expect(ARTEFACT_PAGE_GUARD_SCRIPT.startsWith(ARTEFACT_PAGE_PICK_SCRIPT)).toBe(true)
    expect(ARTEFACT_PAGE_PICK_SCRIPT).toContain(JSON.stringify(ARTEFACT_PAGE_PICK_MESSAGE))
    // It is plain script: the page runs it as it is written here.
    expect(() => new Function(ARTEFACT_PAGE_PICK_SCRIPT)).not.toThrow()
  })

  it('is passed on by the wrapper only while hq says it is picking, rebuilt field by field', () => {
    expect(ARTEFACT_WRAPPER_SCRIPT).toContain(`v.source===parent&&v.origin===hq`)
    expect(ARTEFACT_WRAPPER_SCRIPT).toContain(`picking&&d&&d.type===${JSON.stringify(ARTEFACT_PAGE_PICK_MESSAGE)}`)
    expect(ARTEFACT_WRAPPER_SCRIPT).not.toContain('part:d.part')
    expect(() => new Function(ARTEFACT_WRAPPER_SCRIPT)).not.toThrow()
  })

  it("says where the pointer's outline goes as a rectangle or none, and nothing else", () => {
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: [10, 20, 300, 40], text: 'x', part: {} }))
      .toEqual({ rect: [10, 20, 300, 40] })
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: null })).toEqual({ rect: null })
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: [10, 20, -1, 40] })).toBeNull()
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: [10, 20, Infinity, 40] })).toBeNull()
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: [10, 20, 30] })).toBeNull()
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_POINTING_MESSAGE })).toBeNull()
    expect(readPagePointingMessage({ type: ARTEFACT_PAGE_PICK_MESSAGE, rect: [0, 0, 1, 1] })).toBeNull()
  })

  it("passes the pointer's outline on in the wrapper only while picking, as four numbers or none", () => {
    expect(ARTEFACT_PAGE_PICK_SCRIPT).toContain(JSON.stringify(ARTEFACT_PAGE_POINTING_MESSAGE))
    expect(ARTEFACT_WRAPPER_SCRIPT).toContain(`picking&&d&&d.type===${JSON.stringify(ARTEFACT_PAGE_POINTING_MESSAGE)}`)
    expect(ARTEFACT_WRAPPER_SCRIPT).not.toContain('rect:d.rect')
  })
})

