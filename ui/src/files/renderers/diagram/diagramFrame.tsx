/**
 * A diagram drawn by the diagram viewer on the files address (core's `diagramViewer.ts`): Mermaid's code runs only
 * there, two frames down, never in hq's page. This frame is the viewer, sandboxed to scripts and its own origin as the
 * PDF viewer's is, given the ticket in its address's fragment. What it reports, and the box or arrow it proposes in
 * Comments mode, are taken only from that frame's window on the files address, a pick only while ＋ Add is picking.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ARTEFACT_WRAPPER_FRAME_SANDBOX, DIAGRAM_PREVIEW_LIMIT, DIAGRAM_VIEWER_PATH, pagePickingMessage, readDiagramPickMessage,
  readDiagramViewerMessage,
} from '@agenthix/core'
import type { RendererReport } from '@agenthix/core'
import { ReadFailure } from '../../../attention/ReadFailure'
import type { RendererProps } from '../../renderer'

/**
 * A diagram that cannot be drawn keeps its view, so Source stays a press away: the drawing's place says why, as a final
 * answer (no Try again), and the frame is told the view is ready. A file that cannot be read at all (the relay not
 * answering, the file changed) is the frame's to say, as for any file.
 */
const UNDRAWN: Partial<Record<string, string>> = {
  unreadable: "This diagram can't be drawn here: Mermaid could not read it, or it is a kind this viewer does not draw (a mind map, an architecture diagram). Its text is under Source.",
  'too-large': 'This diagram is too large to draw here (over 100 KB). Its text is under Source.',
}

const TICKET_PATH = /^\/t\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*(\/[^/?#]+)*$/

/**
 * The viewer's page for a ticket, a single file's or a file inside a folder ticket's: the files origin, the viewer's
 * path, the ticket's path and the theme in the fragment. Null for anything else, and on hq's own origin, where a frame
 * with its own origin would be hq's page.
 */
export function diagramViewerSource(link: string, theme: 'light' | 'dark', hqOrigin: string | undefined = globalThis.location?.origin): { origin: string; src: string } | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.search || !TICKET_PATH.test(url.pathname)) return null
  if (url.pathname.split('/').some(p => p === '.' || p === '..')) return null
  if (hqOrigin && url.origin === hqOrigin) return null
  return { origin: url.origin, src: `${url.origin}${DIAGRAM_VIEWER_PATH}#${new URLSearchParams({ link: url.pathname, theme })}` }
}

export function DiagramFrame({ facts, link, report: tell, comments }: RendererProps) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [undrawn, setUndrawn] = useState<string | null>(null)
  const report = useCallback((r: RendererReport) => {
    const words = r.state === 'failed' ? UNDRAWN[r.reason] : undefined
    if (words) {
      setUndrawn(words)
      tell({ state: 'ready' })
    } else tell(r)
  }, [tell])
  // Loaded once, from the first ticket: the viewer reads the text once.
  const [first] = useState(link)
  const tooLarge = facts.size > DIAGRAM_PREVIEW_LIMIT
  const source = tooLarge ? null : diagramViewerSource(first, document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  const origin = source?.origin ?? null

  const picking = comments?.picking ?? false
  const pickingNow = useRef(picking)
  pickingNow.current = picking
  const onPick = useRef(comments?.onPick)
  onPick.current = comments?.onPick

  // As a page's frame: told in Comments mode whether ＋ Add is picking, again when the viewer loads, and that it stopped
  // when Comments mode closes.
  const inComments = !!comments
  const told = useRef(false)
  const tellPicking = useCallback(() => {
    if ((!inComments && !told.current) || !origin || !frame.current?.contentWindow) return
    told.current = inComments
    frame.current.contentWindow.postMessage(pagePickingMessage(inComments && pickingNow.current), origin)
  }, [inComments, origin])
  useEffect(() => { tellPicking() }, [tellPicking, picking])

  useEffect(() => {
    if (tooLarge) {
      report({ state: 'failed', reason: 'too-large' })
      return
    }
    if (!origin) {
      report({ state: 'failed', reason: 'unavailable' })
      return
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || !frame.current || event.source !== frame.current.contentWindow) return
      const part = readDiagramPickMessage(event.data)
      if (part) {
        if (pickingNow.current) onPick.current?.(part, 'page')
        return
      }
      const r = readDiagramViewerMessage(event.data)
      if (r) report(r)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [tooLarge, origin, report])

  if (undrawn) return <ReadFailure what="The diagram" final={undrawn} />
  if (!source) return null
  return (
    <iframe
      ref={frame} title={facts.name} src={source.src} sandbox={ARTEFACT_WRAPPER_FRAME_SANDBOX} referrerPolicy="no-referrer"
      onLoad={tellPicking}
      className="block h-full min-h-[24rem] w-full rounded-md border border-border bg-surface-0"
    />
  )
}
