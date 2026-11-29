import { describe, expect, it } from 'vitest'
import { readHostCommand } from '../messages'
import { areaOn, placeOn } from '../comments'

const box = { left: 100, top: 50, width: 400, height: 800 }

describe("the PDF viewer's Comments mode @SC-2254", () => {
  it('turns a drag on a page into an area of that page, as fractions, either way round', () => {
    expect(areaOn(box, { x: 140, y: 130 }, { x: 300, y: 450 })).toEqual([0.1, 0.1, 0.4, 0.4])
    expect(areaOn(box, { x: 300, y: 450 }, { x: 140, y: 130 })).toEqual([0.1, 0.1, 0.4, 0.4])
    // Past the page's edge, it stops at the edge; nothing drawn, nothing proposed.
    expect(areaOn(box, { x: 0, y: 0 }, { x: 140, y: 130 })).toEqual([0, 0, 0.1, 0.1])
    expect(areaOn(box, { x: 140, y: 130 }, { x: 140, y: 130 })).toBeNull()
  })

  it("places a pin's area on its page's box", () => {
    expect(placeOn(box, [0.1, 0.1, 0.4, 0.4])).toEqual([140, 130, 160, 320])
  })

  it('takes a renewed ticket only as a ticket path, and picking and pins as core reads them', () => {
    expect(readHostCommand({ source: 'pdf-viewer-host', version: 1, link: 'https://evil.example/t/a.b.c' })).toBeNull()
    expect(readHostCommand({ source: 'pdf-viewer-host', version: 1, picking: false })).toEqual({ picking: false })
    expect(readHostCommand({ source: 'pdf-viewer-host', version: 1, pins: [], reveal: null })).toEqual({ pins: [], reveal: null })
  })
})
