import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { withConversation } from '../../../dock/dockAddress'
import { withViewer } from '../../../storage/pages/viewer/viewerAddress'

/**
 * A page counts as the place's once this long has passed with both unchanged. An address changes a moment before the
 * page it left takes its menu back, and in that moment the new page would be kept as the old place's.
 */
export const SETTLE_MS = 100

/**
 * The last page opened in each rail place, in this page session only, as the slot's remembered places are (P4b): what
 * pressing the place again returns to. A page belongs to the place lit while it shows, so a board opened from the
 * Boards panel is Boards', and one opened inside a project is Projects'. The open conversation and an open file are not
 * part of it: they are the dock's and the viewer's, wherever the person is. Dropped when another person signs in.
 */
export function useLastPages(litRail: string | null, viewer: string | null): Record<string, string> {
  const { pathname, search, hash } = useLocation()
  const [pages, setPages] = useState<Record<string, string>>({})
  const of = useRef(viewer)
  useEffect(() => {
    if (of.current !== viewer) { of.current = viewer; setPages({}) }
  }, [viewer])
  useEffect(() => {
    if (!litRail) return
    const page = withConversation({ pathname, search: withViewer(search, null), hash }, null)
    const t = setTimeout(() => setPages((prev) => (prev[litRail] === page ? prev : { ...prev, [litRail]: page })), SETTLE_MS)
    return () => clearTimeout(t)
  }, [litRail, pathname, search, hash])
  return pages
}
