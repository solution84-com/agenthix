/**
 * The diagram viewer page (artefacts spec section 5; `src/viewer/diagramPolicy.ts`). It reads the diagram's text from
 * the ticket in its address's fragment and hands it to the drawing frame, where Mermaid runs with an origin of its
 * own; the text is never put in this document. It reports to hq's page, to hq's origin only, and passes on a press on
 * a box only while hq's page has said ＋ Add is picking, rebuilt as a `node` part that names something in the source.
 */
import {
  diagramPickMessage, diagramSourceNames, diagramViewerMessage, pagePickingMessage, readDiagramPickMessage,
  ARTEFACT_PAGE_PICKING_MESSAGE,
} from '@agenthix/core/diagram-viewer'
import type { RendererReport } from '@agenthix/core'
import { readDiagramAddress } from './address'
import { DRAW_SOURCE, readDrawState, type DrawSource } from './frameMessages'
import { readSource } from './readSource'

const reportTo = document.querySelector('meta[name="report-to-origin"]')?.getAttribute('content') ?? null
const frame = document.getElementById('draw') as HTMLIFrameElement | null

/** How long the drawing may take to say it is waiting, and then to draw, before the viewer says it cannot be drawn. */
const WAITING_WITHIN_MS = 10_000
const DRAWN_WITHIN_MS = 20_000

let reported = false
let watchdog = 0
function report(r: RendererReport): void {
  window.clearTimeout(watchdog)
  if (reported) return
  reported = true
  if (reportTo && window.parent !== window) window.parent.postMessage(diagramViewerMessage(r), reportTo)
}

let text: string | null = null
let theme: 'light' | 'dark' = 'light'
let waiting = false
let handed = false
let picking = false

// The drawing has an opaque origin, which no target origin can name: it is the frame's own window, and this page's
// policy lets that frame hold nothing but the drawing's address, so the text goes nowhere else.
const toDrawing = (message: unknown) => frame?.contentWindow?.postMessage(message, '*')

// A drawing that never answers (its script did not run, or Mermaid never finished) is said as one that cannot be drawn.
function watch(ms: number): void {
  window.clearTimeout(watchdog)
  watchdog = window.setTimeout(() => report({ state: 'failed', reason: 'unreadable' }), ms)
}

function hand(): void {
  if (handed || !waiting || text === null) return
  handed = true
  watch(DRAWN_WITHIN_MS)
  const source: DrawSource = { type: DRAW_SOURCE, text, theme }
  toDrawing(source)
  toDrawing(pagePickingMessage(picking))
}

window.addEventListener('message', event => {
  const data = event.data as { type?: unknown; picking?: unknown } | null
  if (reportTo && event.source === window.parent && event.origin === reportTo) {
    if (data?.type === ARTEFACT_PAGE_PICKING_MESSAGE && typeof data?.picking === 'boolean') {
      picking = data?.picking === true
      if (handed) toDrawing(pagePickingMessage(picking))
    }
    return
  }
  if (!frame || event.source !== frame.contentWindow || event.origin !== 'null') return
  const state = readDrawState(event.data)
  if (state?.state === 'waiting') {
    waiting = true
    hand()
  } else if (state?.state === 'drawn') {
    report({ state: 'ready' })
  } else if (state?.state === 'failed') {
    report({ state: 'failed', reason: state.reason ?? 'unreadable' })
  } else if (picking && reportTo && text !== null) {
    const part = readDiagramPickMessage(event.data)
    if (part && diagramSourceNames(text, part.node)) window.parent.postMessage(diagramPickMessage(part.node), reportTo)
  }
})

async function start(): Promise<void> {
  const address = readDiagramAddress(location.hash)
  if (!address || !frame) {
    report({ state: 'failed', reason: 'unavailable' })
    return
  }
  theme = address.theme
  document.documentElement.dataset.theme = theme
  const read = await readSource(`${location.origin}${address.ticketPath}`)
  if (!read.ok) {
    report({ state: 'failed', reason: read.reason })
    return
  }
  text = read.text
  if (!waiting) watch(WAITING_WITHIN_MS)
  hand()
}

void start()
