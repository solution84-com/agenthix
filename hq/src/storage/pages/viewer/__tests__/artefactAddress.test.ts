import { describe, expect, it } from 'vitest'
import { readViewerTarget, viewerTargetOf, withViewer, type ViewerTarget } from '../viewerAddress'

const enc = (v: unknown) => `?open=${encodeURIComponent(btoa(JSON.stringify(v)))}`

describe("an artefact's own address (artefacts spec section 6)", () => {
  it('names the artefact, and one of its files, so a link or a reload opens the same view', () => {
    const target: ViewerTarget = { kind: 'artefact', id: '20261124T095900000Z-aaaa1111', file: 'images/logo.png', from: { kind: 'conversation' } }
    expect(viewerTargetOf(withViewer('?c=c1', target))).toEqual(target)
  })

  it('drops a file that climbs out of the artefact, and refuses an id that is not one', () => {
    expect(viewerTargetOf(enc({ kind: 'artefact', id: 'a1', file: '../secrets', from: { kind: 'page' } }))).toEqual({ kind: 'artefact', id: 'a1', from: { kind: 'page' } })
    expect(viewerTargetOf(enc({ kind: 'artefact', id: 'a1', file: '/etc/passwd', from: { kind: 'page' } }))).toEqual({ kind: 'artefact', id: 'a1', from: { kind: 'page' } })
    expect(viewerTargetOf(enc({ kind: 'artefact', id: '../x', from: { kind: 'page' } }))).toBeNull()
  })

  it("reads a place's own artefact the same way, and never a comment on it", () => {
    const target: ViewerTarget = { kind: 'placeArtefact', id: 'a1', file: 'images/logo.png', from: { kind: 'page' } }
    expect(readViewerTarget({ ...target, comment: '20261124T095900000Z-aaaa1111' })).toEqual(target)
    expect(readViewerTarget({ kind: 'placeArtefact', id: '../x', from: { kind: 'page' } })).toBeNull()
    expect(readViewerTarget({ kind: 'placeArtefact', id: 'a1', file: '../secrets' })).toEqual({ kind: 'placeArtefact', id: 'a1', from: { kind: 'page' } })
  })
})
