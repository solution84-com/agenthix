import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  pdfViewerPickingMessage, pdfViewerPinsMessage, readCommentPart, readPdfViewerCommentMessage, type PdfPinPart,
} from '@agenthix/core'
import type { RendererComments } from '../../comments/rendererComments'
import { useLostReport } from '../../comments/useLostReport'

type Rect = [number, number, number, number]

/**
 * The pins the viewer is told of: each area of a page under its index. Any other part (a PDF's text has no place to
 * find yet) is `unplaced`, and reads *Unpinned* rather than going without a pin unsaid.
 */
export function pdfParts(comments: RendererComments | undefined): { parts: PdfPinPart[]; keys: string[]; reveal: number | null; unplaced: string[] } {
  const parts: PdfPinPart[] = []
  const keys: string[] = []
  const unplaced: string[] = []
  for (const pin of comments?.pins ?? []) {
    if (pin.part.kind !== 'area' || !pin.part.page) { unplaced.push(pin.id); continue }
    parts.push({ key: keys.length, page: pin.part.page, area: pin.part.area })
    keys.push(pin.id)
  }
  const selected = comments?.selected ? keys.indexOf(comments.selected) : -1
  return { parts, keys, reveal: selected >= 0 ? selected : null, unplaced }
}

/**
 * Comments mode across the PDF viewer's frame (core's `pdfViewer.ts`): the viewer is told whether ＋ Add is picking and
 * the pins' areas, again when it loads, and told it stopped when Comments mode closes; what it reports is taken only
 * from its own frame on the files address: a pick only while picking, read again as an area of a page and marked as
 * from the page (security rules 11 and 13), and where each pin's area is drawn.
 */
export function usePdfComments(frame: RefObject<HTMLIFrameElement | null>, origin: string | undefined, comments: RendererComments | undefined) {
  const { parts, keys, reveal, unplaced } = useMemo(() => pdfParts(comments), [comments])
  const [places, setPlaces] = useState<ReadonlyMap<number, Rect | 'lost'>>(new Map())
  const inComments = !!comments
  const picking = inComments && !!comments?.picking
  const pins = JSON.stringify(pdfViewerPinsMessage(parts, reveal))
  const told = useRef(false)
  const pickingNow = useRef(picking)
  pickingNow.current = picking
  const onPick = useRef(comments?.onPick)
  onPick.current = comments?.onPick

  const tell = useMemo(() => () => {
    const target = frame.current?.contentWindow
    if ((!inComments && !told.current) || !origin || !target) return
    told.current = inComments
    target.postMessage(pdfViewerPickingMessage(picking), origin)
    target.postMessage(JSON.parse(pins), origin)
  }, [frame, origin, inComments, picking, pins])
  useEffect(() => { tell() }, [tell])
  useEffect(() => { setPlaces(new Map()) }, [pins])

  useEffect(() => {
    if (!origin) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || !frame.current || event.source !== frame.current.contentWindow) return
      const m = readPdfViewerCommentMessage(event.data)
      if (!m) return
      if ('pick' in m) {
        const part = readCommentPart(m.pick)
        if (part?.kind === 'area' && pickingNow.current) onPick.current?.(part, 'page')
        return
      }
      setPlaces(new Map(m.places.map(p => [p.key, p.rect] as const)))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [origin, frame])

  useLostReport(comments, unplaced)

  return { places, keys, tell }
}
