import { describe, expect, it } from 'vitest'
import {
  ARTEFACT_PAGE_GUARD_SCRIPT, ARTEFACT_PAGE_PIN_SCRIPT, ARTEFACT_PAGE_PINS_MESSAGE, ARTEFACT_PAGE_PLACES_MESSAGE,
  ARTEFACT_WRAPPER_SCRIPT, PAGE_PINS_MAX, pagePinPart, pagePinsMessage, readPagePlacesMessage,
} from '../index.js'

describe("a page's pins @SC-2255", () => {
  it('tell the page only an element or an area, under its key: no id, words, author or state', () => {
    expect(pagePinPart(0, { kind: 'element', element: 'html > h1:nth-of-type(1)', text: 'Hi', near: [4, 8], ...{ says: 'x', id: 'c1' } }))
      .toEqual({ key: 0, kind: 'element', element: 'html > h1:nth-of-type(1)', text: 'Hi', near: [4, 8] })
    expect(pagePinPart(3, { kind: 'area', area: [0.1, 0.2, 0.3, 0.4] })).toEqual({ key: 3, kind: 'area', area: [0.1, 0.2, 0.3, 0.4] })
    expect(pagePinPart(1, { kind: 'lines', text: 'x' })).toBeNull()
    expect(pagePinPart(1, { kind: 'area', area: [0.9, 0, 0.5, 1] })).toBeNull()
    expect(pagePinPart(PAGE_PINS_MAX, { kind: 'area', area: [0, 0, 1, 1] })).toBeNull()
    expect(pagePinPart(0, { kind: 'element', element: 'a'.repeat(1001), text: '' })).toBeNull()
    expect(pagePinsMessage([], null)).toEqual({ type: ARTEFACT_PAGE_PINS_MESSAGE, parts: [], reveal: null })
  })

  it('take back only keys with a rectangle, or lost', () => {
    expect(readPagePlacesMessage({ type: ARTEFACT_PAGE_PLACES_MESSAGE, places: [{ key: 0, rect: [1, 2, 3, 4], says: 'x' }, { key: 1, lost: true }] }))
      .toEqual([{ key: 0, rect: [1, 2, 3, 4] }, { key: 1, lost: true }])
    for (const bad of [
      { type: 'other', places: [] },
      { type: ARTEFACT_PAGE_PLACES_MESSAGE, places: [{ key: -1, lost: true }] },
      { type: ARTEFACT_PAGE_PLACES_MESSAGE, places: [{ key: 0.5, lost: true }] },
      { type: ARTEFACT_PAGE_PLACES_MESSAGE, places: [{ key: 0, rect: [1, 2, -3, 4] }] },
      { type: ARTEFACT_PAGE_PLACES_MESSAGE, places: [{ key: 0, rect: [1, 2, Infinity, 4] }] },
      { type: ARTEFACT_PAGE_PLACES_MESSAGE, places: [{ key: 0, rect: [1, 2, 3] }] },
      { type: ARTEFACT_PAGE_PLACES_MESSAGE, places: Array.from({ length: PAGE_PINS_MAX + 1 }, (_, i) => ({ key: i % 10, lost: true })) },
    ]) expect(readPagePlacesMessage(bad)).toBeNull()
  })

  it('are found by the platform script the page runs beside the pick, which is plain script', () => {
    expect(ARTEFACT_PAGE_GUARD_SCRIPT).toContain(ARTEFACT_PAGE_PIN_SCRIPT)
    expect(ARTEFACT_PAGE_PIN_SCRIPT).toContain(JSON.stringify(ARTEFACT_PAGE_PLACES_MESSAGE))
    expect(() => new Function(ARTEFACT_PAGE_PIN_SCRIPT)).not.toThrow()
  })

  it('pass through the wrapper: parts only from hq, places only while it holds parts, each rebuilt', () => {
    expect(ARTEFACT_WRAPPER_SCRIPT).toContain(`d.type===${JSON.stringify(ARTEFACT_PAGE_PINS_MESSAGE)}`)
    expect(ARTEFACT_WRAPPER_SCRIPT).toContain(`pins.length&&d&&d.type===${JSON.stringify(ARTEFACT_PAGE_PLACES_MESSAGE)}`)
    expect(ARTEFACT_WRAPPER_SCRIPT).not.toContain('places:d.places')
    expect(ARTEFACT_WRAPPER_SCRIPT).not.toContain('parts:d.parts')
  })
})
