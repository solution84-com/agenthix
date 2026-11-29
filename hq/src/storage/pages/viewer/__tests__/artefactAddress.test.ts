import { describe, expect, it } from 'vitest'
import { viewerTargetOf, withViewer, type ViewerTarget } from '../viewerAddress'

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
})
