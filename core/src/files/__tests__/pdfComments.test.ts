import { describe, expect, it } from 'vitest'
import {
  pdfViewerHostMessage, pdfViewerPickMessage, pdfViewerPickingMessage, pdfViewerPinsMessage, pdfViewerPlacesMessage,
  readPdfViewerCommentMessage, readPdfViewerHostCommand, readPdfViewerMessage, readPdfViewerHostMessage,
} from '../pdfViewer.js'

describe("Comments mode's PDF messages", () => {
  it('tell the viewer a renewed ticket, picking, or the pins, each read back exactly', () => {
    expect(readPdfViewerHostCommand(pdfViewerHostMessage('/t/a.b.c'))).toEqual({ link: '/t/a.b.c' })
    expect(readPdfViewerHostCommand(pdfViewerPickingMessage(true))).toEqual({ picking: true })
    expect(readPdfViewerHostCommand(pdfViewerPinsMessage([{ key: 0, page: 2, area: [0.1, 0.1, 0.2, 0.2] }], 0)))
      .toEqual({ pins: [{ key: 0, page: 2, area: [0.1, 0.1, 0.2, 0.2] }], reveal: 0 })
    // A pin that is not an area of a page is left out; extra fields are not kept.
    expect(readPdfViewerHostCommand({ source: 'pdf-viewer-host', version: 1, reveal: 7,
      pins: [{ key: 0, page: 0, area: [0, 0, 1, 1] }, { key: 1, page: 1, area: [0.5, 0, 0.6, 1] }, { key: 2, page: 1, area: [0, 0, 1, 1], says: 'x' }] }))
      .toEqual({ pins: [{ key: 2, page: 1, area: [0, 0, 1, 1] }], reveal: 7 })
    expect(readPdfViewerHostCommand({ source: 'pdf-viewer-host', version: 2, picking: true })).toBeNull()
    // An older reader of the link alone still takes only the link.
    expect(readPdfViewerHostMessage(pdfViewerPickingMessage(true))).toBeNull()
  })

  it("take from the viewer only an area of one page as a pick, and keys with rectangles as places", () => {
    expect(readPdfViewerCommentMessage(pdfViewerPickMessage({ kind: 'area', area: [0.1, 0.2, 0.3, 0.4], page: 3 })))
      .toEqual({ pick: { kind: 'area', area: [0.1, 0.2, 0.3, 0.4], page: 3 } })
    expect(readPdfViewerCommentMessage({ source: 'pdf-viewer', version: 1, pick: { kind: 'area', area: [0, 0, 1, 1], page: 1, says: 'Ship it' } }))
      .toEqual({ pick: { kind: 'area', area: [0, 0, 1, 1], page: 1 } })
    for (const pick of [{ kind: 'text', page: 1, text: 'x' }, { kind: 'area', area: [0, 0, 1, 1] }, { kind: 'area', area: [0, 0, 1, 1], page: 0 }, null])
      expect(readPdfViewerCommentMessage({ source: 'pdf-viewer', version: 1, pick })).toBeNull()
    expect(readPdfViewerCommentMessage(pdfViewerPlacesMessage([{ key: 1, rect: [10, 20, 30, 40] }]))).toEqual({ places: [{ key: 1, rect: [10, 20, 30, 40] }] })
    expect(readPdfViewerCommentMessage({ source: 'pdf-viewer', version: 1, places: [{ key: 1, rect: [10, 20, -1, 40] }] })).toBeNull()
    expect(readPdfViewerCommentMessage({ source: 'pdf-viewer', version: 1, places: [{ key: 900, rect: [0, 0, 1, 1] }] })).toBeNull()
    // The report reader is unchanged by them: a pick is not a report.
    expect(readPdfViewerMessage(pdfViewerPickMessage({ kind: 'area', area: [0, 0, 1, 1], page: 1 }))).toBeNull()
  })
})
