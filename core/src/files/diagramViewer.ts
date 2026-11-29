/**
 * The diagram viewer's addresses, limit and messages (artefacts spec section 5, adr-0202). A Mermaid file is drawn on
 * the files address in two frames, as a page artefact is:
 *
 * - **The viewer** (`DIAGRAM_VIEWER_PATH`), framed by hq's page with scripts and its own origin, as the PDF viewer is.
 *   It reads the file by the ticket in its address's fragment and never puts the file's text in its own document. It
 *   sends `diagram-viewer` messages to hq's origin alone, and passes on a press on a box, only while hq's page says
 *   ＋ Add is picking, rebuilt as a `node` part (core's page pick messages, `pagePick.ts`).
 * - **The drawing** (`DIAGRAM_DRAW_PATH`), framed by the viewer with scripts alone, so with an origin of its own and
 *   no access to the viewer, the ticket or the files address. Mermaid runs only there, given the text by message.
 */
import type { RendererFailure, RendererReport } from './contract.js'
import { readCommentPart } from '../comments/commentParts.js'
import { quotePart } from '../comments/commentQuote.js'
import { ARTEFACT_PAGE_PICK_MESSAGE, ARTEFACT_PAGE_PICKING_MESSAGE, pagePickingMessage } from '../artefacts/pagePick.js'

// The drawing strips resource hints from what Mermaid drew, as the relay does from a page (`pageServing.ts`), and the
// viewer passes the picking flag on in the page's own words; both read them from here, the viewer's one entry into core.
export { withoutResourceHints } from '../artefacts/pageServing.js'
export { ARTEFACT_PAGE_PICKING_MESSAGE, pagePickingMessage }

export const DIAGRAM_VIEWER_PATH = '/viewer/diagram'
export const DIAGRAM_DRAW_PATH = '/viewer/diagram/draw'

/** The drawing's frame inside the viewer: scripts, and nothing else (no same-origin, top navigation, pop-ups or forms). */
export const DIAGRAM_DRAW_FRAME_SANDBOX = 'allow-scripts'

/** A diagram is drawn up to 100 KB of source; past that only its source is shown. */
export const DIAGRAM_PREVIEW_LIMIT = 100 * 1024

export const DIAGRAM_VIEWER_MESSAGE_SOURCE = 'diagram-viewer'
export const DIAGRAM_VIEWER_MESSAGE_VERSION = 1

export type DiagramViewerMessage = {
  source: typeof DIAGRAM_VIEWER_MESSAGE_SOURCE
  version: typeof DIAGRAM_VIEWER_MESSAGE_VERSION
  report: RendererReport
}

export function diagramViewerMessage(report: RendererReport): DiagramViewerMessage {
  return { source: DIAGRAM_VIEWER_MESSAGE_SOURCE, version: DIAGRAM_VIEWER_MESSAGE_VERSION, report }
}

const FAILURES: ReadonlySet<string> = new Set<RendererFailure>(['unreadable', 'too-large', 'changed', 'unavailable'])

/** The viewer's report, or null for anything not exactly its shape. It reports ready or failed, never partial. */
export function readDiagramViewerMessage(data: unknown): RendererReport | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { source?: unknown; version?: unknown; report?: unknown }
  if (m.source !== DIAGRAM_VIEWER_MESSAGE_SOURCE || m.version !== DIAGRAM_VIEWER_MESSAGE_VERSION) return null
  const r = m.report as { state?: unknown; reason?: unknown } | undefined
  if (r?.state === 'ready') return { state: 'ready' }
  if (r?.state === 'failed' && typeof r.reason === 'string' && FAILURES.has(r.reason)) return { state: 'failed', reason: r.reason as RendererFailure }
  return null
}

export type DiagramPickedPart = { kind: 'node'; node: string }

export function diagramPickMessage(node: string): { type: typeof ARTEFACT_PAGE_PICK_MESSAGE; part: DiagramPickedPart } {
  return { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node } }
}

/** The part a diagram's pick proposes, or null for anything else: only a `node`, within core's caps. */
export function readDiagramPickMessage(data: unknown): DiagramPickedPart | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as Record<string, unknown>
  if (m.type !== ARTEFACT_PAGE_PICK_MESSAGE) return null
  const part = readCommentPart(m.part)
  return part?.kind === 'node' ? { kind: 'node', node: part.node } : null
}

/** Whether `node` names something in the diagram's source as a comment's part finds it again (`quotePart`). */
export function diagramSourceNames(source: string, node: string): boolean {
  return quotePart({ kind: 'node', node }, source).ok
}
