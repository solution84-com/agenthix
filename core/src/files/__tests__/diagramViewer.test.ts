import { describe, expect, it } from 'vitest'
import { ARTEFACT_PAGE_PICK_MESSAGE } from '../../artefacts/pagePick.js'
import {
  DIAGRAM_PREVIEW_LIMIT,
  diagramPickMessage,
  diagramSourceNames,
  diagramViewerMessage,
  readDiagramPickMessage,
  readDiagramViewerMessage,
} from '../diagramViewer.js'

describe('the diagram viewer messages', () => {
  it('keeps the shapes both sides send', () => {
    expect(diagramViewerMessage({ state: 'ready' })).toEqual({ source: 'diagram-viewer', version: 1, report: { state: 'ready' } })
    expect(diagramPickMessage('Coupon')).toEqual({ type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node: 'Coupon' } })
    expect(DIAGRAM_PREVIEW_LIMIT).toBe(100 * 1024)
  })

  it('reads a ready report and a known failure, and nothing else', () => {
    expect(readDiagramViewerMessage(diagramViewerMessage({ state: 'ready' }))).toEqual({ state: 'ready' })
    expect(readDiagramViewerMessage(diagramViewerMessage({ state: 'failed', reason: 'too-large' }))).toEqual({ state: 'failed', reason: 'too-large' })
    for (const bad of [null, 'x', {}, { source: 'diagram-viewer', version: 2, report: { state: 'ready' } },
      { source: 'pdf-viewer', version: 1, report: { state: 'ready' } },
      diagramViewerMessage({ state: 'partial', shown: 1 }),
      { source: 'diagram-viewer', version: 1, report: { state: 'failed', reason: 'odd' } }]) {
      expect(readDiagramViewerMessage(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('reads a pick as a node part alone, its other fields dropped', () => {
    expect(readDiagramPickMessage({ ...diagramPickMessage('A'), words: 'hi', state: 'sent' })).toEqual({ kind: 'node', node: 'A' })
    expect(readDiagramPickMessage({ type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node: 'A', text: 'x', words: 'y' } }))
      .toEqual({ kind: 'node', node: 'A' })
    for (const bad of [null, {}, { type: 'other', part: { kind: 'node', node: 'A' } },
      { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'element', element: 'p', text: 'x' } },
      { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'area', area: [0, 0, 1, 1] } },
      diagramPickMessage(''), diagramPickMessage('a'.repeat(501)), diagramPickMessage('a\0b')]) {
      expect(readDiagramPickMessage(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('says whether a name is in the source as a comment finds it again', () => {
    const source = 'flowchart LR\n  %% Hidden is only in a comment\n  Cart --> Coupon\n  Coupon -->|applies| Total'
    expect(diagramSourceNames(source, 'Coupon')).toBe(true)
    expect(diagramSourceNames(source, 'Cart --> Coupon')).toBe(true)
    expect(diagramSourceNames(source, 'Hidden')).toBe(false)
    expect(diagramSourceNames(source, 'Coup')).toBe(false)
  })
})
