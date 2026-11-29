/**
 * The two messages a PDF preview passes by `postMessage`, and the size it previews up to. The viewer page on the files
 * address sends `pdf-viewer` messages to the page that framed it; that page sends back `pdf-viewer-host` messages, each
 * the path of a renewed ticket for the same file. The relay's viewer and the shared PDF renderer both read these.
 */
import type { RendererFailure, RendererReport } from './contract.js'

/** A PDF is previewed up to 50 MB, read by range. */
export const PDF_PREVIEW_LIMIT = 50 * 1024 * 1024

export const PDF_VIEWER_MESSAGE_SOURCE = 'pdf-viewer'
export const PDF_VIEWER_HOST_MESSAGE_SOURCE = 'pdf-viewer-host'
export const PDF_VIEWER_MESSAGE_VERSION = 1

export type PdfViewerMessage = {
  source: typeof PDF_VIEWER_MESSAGE_SOURCE
  version: typeof PDF_VIEWER_MESSAGE_VERSION
  report?: RendererReport
  pages?: number
}

export type PdfViewerHostMessage = {
  source: typeof PDF_VIEWER_HOST_MESSAGE_SOURCE
  version: typeof PDF_VIEWER_MESSAGE_VERSION
  link: string
}

export function pdfViewerMessage(body: { report?: RendererReport; pages?: number }): PdfViewerMessage {
  return { source: PDF_VIEWER_MESSAGE_SOURCE, version: PDF_VIEWER_MESSAGE_VERSION, ...body }
}

export function pdfViewerHostMessage(link: string): PdfViewerHostMessage {
  return { source: PDF_VIEWER_HOST_MESSAGE_SOURCE, version: PDF_VIEWER_MESSAGE_VERSION, link }
}

const FAILURES: ReadonlySet<string> = new Set<RendererFailure>(['unreadable', 'too-large', 'changed', 'unavailable'])

/** The viewer's message, or null for anything not exactly its shape. The viewer reports ready or failed, never partial. */
export function readPdfViewerMessage(data: unknown): { report?: RendererReport; pages?: number } | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { source?: unknown; version?: unknown; report?: unknown; pages?: unknown }
  if (m.source !== PDF_VIEWER_MESSAGE_SOURCE || m.version !== PDF_VIEWER_MESSAGE_VERSION) return null
  if (m.pages !== undefined) return Number.isSafeInteger(m.pages) && (m.pages as number) > 0 ? { pages: m.pages as number } : null
  const r = m.report as { state?: unknown; reason?: unknown } | undefined
  if (r?.state === 'ready') return { report: { state: 'ready' } }
  if (r?.state === 'failed' && typeof r.reason === 'string' && FAILURES.has(r.reason)) {
    return { report: { state: 'failed', reason: r.reason as RendererFailure } }
  }
  return null
}

/** The link in the framing page's message, or null for anything not exactly that shape. */
export function readPdfViewerHostMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { source?: unknown; version?: unknown; link?: unknown }
  if (m.source !== PDF_VIEWER_HOST_MESSAGE_SOURCE || m.version !== PDF_VIEWER_MESSAGE_VERSION || typeof m.link !== 'string') return null
  return m.link
}

/*
 * Comments mode on a PDF (the unit's comments spec, *the part and re-finding it*, section 1: "an area with its page").
 * Added beside the messages above, in the same version: an hq that does not know them drops them, as each reader
 * drops anything not exactly its shape.
 *
 * - hq's page tells the viewer whether ＋ Add is picking, and the pins' parts under their index (an area and its page:
 *   no comment id, number or words), with the one to scroll to.
 * - The viewer proposes a pick (an area of one page, as fractions of that page) only while it is told it is picking,
 *   and reports where each pin's area is drawn, in its frame's coordinates. hq's page takes either only from that
 *   frame on the files address, a pick only while picking, and reads the pick again with `readCommentPart`.
 */
export type PdfPinPart = { key: number; page: number; area: [number, number, number, number] }
export type PdfPlace = { key: number; rect: [number, number, number, number] }
export type PdfViewerHostCommand = { link: string } | { picking: boolean } | { pins: PdfPinPart[]; reveal: number | null }

/** The most pins one PDF is told of. */
export const PDF_PINS_MAX = 200

export function pdfViewerPickingMessage(picking: boolean) {
  return { source: PDF_VIEWER_HOST_MESSAGE_SOURCE, version: PDF_VIEWER_MESSAGE_VERSION, picking }
}

export function pdfViewerPinsMessage(pins: readonly PdfPinPart[], reveal: number | null) {
  return { source: PDF_VIEWER_HOST_MESSAGE_SOURCE, version: PDF_VIEWER_MESSAGE_VERSION, pins: pins.slice(0, PDF_PINS_MAX), reveal }
}

export function pdfViewerPickMessage(part: { kind: 'area'; area: [number, number, number, number]; page: number }) {
  return { source: PDF_VIEWER_MESSAGE_SOURCE, version: PDF_VIEWER_MESSAGE_VERSION, pick: part }
}

export function pdfViewerPlacesMessage(places: readonly PdfPlace[]) {
  return { source: PDF_VIEWER_MESSAGE_SOURCE, version: PDF_VIEWER_MESSAGE_VERSION, places: places.slice(0, PDF_PINS_MAX) }
}

const pinKey = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < PDF_PINS_MAX
const pageNumber = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= 1_000_000
const fraction = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
const coordinate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e7

function readAreaOf(v: unknown): [number, number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every(fraction)) return null
  const [l, t, w, h] = v as number[]
  return w > 0 && h > 0 && l + w <= 1 + 1e-9 && t + h <= 1 + 1e-9 ? [l, t, w, h] : null
}

/** A pin's part as the viewer is told it: a key, a page and an area; null for anything else. */
export function readPdfPinPart(v: unknown): PdfPinPart | null {
  if (typeof v !== 'object' || v === null) return null
  const p = v as { key?: unknown; page?: unknown; area?: unknown }
  const area = readAreaOf(p.area)
  return pinKey(p.key) && pageNumber(p.page) && area ? { key: p.key, page: p.page, area } : null
}

/** What hq's page told the viewer: a renewed ticket, whether it is picking, or the pins; null for anything else. */
export function readPdfViewerHostCommand(data: unknown): PdfViewerHostCommand | null {
  const link = readPdfViewerHostMessage(data)
  if (link !== null) return { link }
  if (typeof data !== 'object' || data === null) return null
  const m = data as { source?: unknown; version?: unknown; picking?: unknown; pins?: unknown; reveal?: unknown }
  if (m.source !== PDF_VIEWER_HOST_MESSAGE_SOURCE || m.version !== PDF_VIEWER_MESSAGE_VERSION) return null
  if (typeof m.picking === 'boolean') return { picking: m.picking }
  if (Array.isArray(m.pins) && m.pins.length <= PDF_PINS_MAX) {
    const pins: PdfPinPart[] = []
    for (const p of m.pins as unknown[]) {
      const pin = readPdfPinPart(p)
      if (pin) pins.push(pin)
    }
    return { pins, reveal: pinKey(m.reveal) ? m.reveal : null }
  }
  return null
}

/** The viewer's pick or its places, or null for anything not exactly one of those. A pick is an area of one page. */
export function readPdfViewerCommentMessage(data: unknown):
  | { pick: { kind: 'area'; area: [number, number, number, number]; page: number } }
  | { places: PdfPlace[] }
  | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { source?: unknown; version?: unknown; pick?: unknown; places?: unknown }
  if (m.source !== PDF_VIEWER_MESSAGE_SOURCE || m.version !== PDF_VIEWER_MESSAGE_VERSION) return null
  if (m.pick !== undefined) {
    const p = m.pick as { kind?: unknown; area?: unknown; page?: unknown } | null
    const area = p && p.kind === 'area' ? readAreaOf(p.area) : null
    return area && pageNumber(p!.page) ? { pick: { kind: 'area', area, page: p!.page as number } } : null
  }
  if (Array.isArray(m.places) && m.places.length <= PDF_PINS_MAX) {
    const places: PdfPlace[] = []
    for (const v of m.places as unknown[]) {
      const p = v as { key?: unknown; rect?: unknown } | null
      if (!p || !pinKey(p.key) || !Array.isArray(p.rect) || p.rect.length !== 4 || !p.rect.every(coordinate)) return null
      const [x, y, w, h] = p.rect as number[]
      if (w < 0 || h < 0) return null
      places.push({ key: p.key, rect: [x, y, w, h] })
    }
    return { places }
  }
  return null
}
