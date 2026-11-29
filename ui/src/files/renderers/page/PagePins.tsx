import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { pagePinPart, pagePinsMessage, readPagePlacesMessage, type PagePinPart } from '@agenthix/core'
import type { RendererComments } from '../../comments/rendererComments'
import { useLostReport } from '../../comments/useLostReport'

type Rect = [number, number, number, number]

/**
 * The parts a page is asked to find: each pin's element or area under its index, the index to scroll to, and the part
 * being picked under one more index (`picked`), so its outline is drawn where the page has it. A pin whose part is
 * of a kind a page has no place for (`unplaced`, such as lines an agent gave) reads *Unpinned*.
 */
export function pageParts(comments: RendererComments | undefined): { parts: PagePinPart[]; keys: string[]; reveal: number | null; picked: number | null; unplaced: string[] } {
  const parts: PagePinPart[] = []
  const keys: string[] = []
  const unplaced: string[] = []
  for (const pin of comments?.pins ?? []) {
    const part = pagePinPart(keys.length, pin.part)
    if (!part) { unplaced.push(pin.id); continue }
    parts.push(part)
    keys.push(pin.id)
  }
  const selected = comments?.selected ? keys.indexOf(comments.selected) : -1
  // Never a comment's id: the picked part's key names no comment, and is never reported lost.
  const pickedPart = comments?.picking && comments.picked ? pagePinPart(keys.length, comments.picked) : null
  if (pickedPart) { parts.push(pickedPart); keys.push('') }
  return { parts, keys, reveal: selected >= 0 ? selected : null, picked: pickedPart ? pickedPart.key : null, unplaced }
}

/**
 * Where a page's pins go (core's `pagePins.ts`): in Comments mode the wrapper is told each pin's part, under its index
 * alone, and again whenever it loads; it reports where each is drawn, taken only from the wrapper's window on the
 * files address. Out of Comments mode it is told there are none. Parts the page cannot find read *Unpinned*.
 */
export function usePagePlaces(frame: RefObject<HTMLIFrameElement | null>, origin: string | null, comments: RendererComments | undefined) {
  const { parts, keys, reveal, picked, unplaced } = useMemo(() => pageParts(comments), [comments])
  const [places, setPlaces] = useState<ReadonlyMap<number, Rect | 'lost'>>(new Map())
  const [lostInPage, setLostInPage] = useState<readonly string[]>([])
  const told = useRef(false)
  const message = JSON.stringify(pagePinsMessage(parts, reveal))
  const keysRef = useRef(keys)
  keysRef.current = keys

  const inComments = !!comments
  // Told only when what the page is told changes (or the wrapper loads): every report it sends back re-renders the view.
  const tell = useMemo(() => () => {
    if ((!inComments && !told.current) || !origin || !frame.current?.contentWindow) return
    told.current = inComments
    frame.current.contentWindow.postMessage(JSON.parse(message), origin)
  }, [inComments, origin, frame, message])
  useEffect(() => { tell() }, [tell])
  useEffect(() => { setPlaces(new Map()) }, [message])

  useEffect(() => {
    if (!origin) return
    const onMessage = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== origin) return
      const read = readPagePlacesMessage(event.data)
      if (!read) return
      const next = new Map<number, Rect | 'lost'>()
      for (const p of read) next.set(p.key, 'lost' in p ? 'lost' : p.rect)
      setPlaces(next)
      const lost = [...next].filter(([, v]) => v === 'lost').map(([k]) => keysRef.current[k]).filter((id): id is string => !!id)
      setLostInPage(was => (was.join('\n') === lost.join('\n') ? was : lost))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [origin, frame])

  useLostReport(comments, [...unplaced, ...lostInPage.filter(id => keys.includes(id))])

  // A press in the page is the page's own and never reaches hq's; the page taking the focus from hq's is the sign of
  // one. It lets go of the chosen comment, as a press on any other file does (never while ＋ Add picks).
  const deselect = comments && !comments.picking && comments.selected ? comments.onDeselect : undefined
  useEffect(() => {
    if (!deselect) return
    const view = frame.current?.ownerDocument.defaultView
    if (!view) return
    let soon = 0
    const onBlur = () => {
      soon = view.setTimeout(() => { if (frame.current && view.document.activeElement === frame.current) deselect() }, 0)
    }
    view.addEventListener('blur', onBlur)
    return () => { view.removeEventListener('blur', onBlur); view.clearTimeout(soon) }
  }, [deselect, frame])

  return { places, keys, tell, picked }
}
