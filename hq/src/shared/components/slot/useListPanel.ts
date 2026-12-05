/**
 * A list panel's reads (places.md §4, L13; R3): Pinned and Recent from `getPanelList`, more pages as the person
 * scrolls, and Find from `findInPlace`. Recent keeps the order it drew while the panel is open (`holdOrder`); which
 * rows it holds always follows the server, so a row the viewer can no longer see leaves at once.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery, getPanelList, findInPlace } from 'wasp/client/operations'
import type { ListPlaceItem, ListPlaceKind, PanelList, FindInPlaceResult, SiteSilence } from '@agenthix/core'
import { holdOrder } from './listPanelView'

/** A page after the first: being read, failed (with its Try again), or idle. */
export type MoreState = { busy: boolean; error: unknown; retry: () => void }

export type RecentRead = {
  /** The first page's read failed and nothing was ever read: the panel says so. */
  error: unknown
  loaded: boolean
  pinned: ListPlaceItem[]
  recent: ListPlaceItem[]
  unanswered: SiteSilence[]
  hasMore: boolean
  loadMore: () => void
  more: MoreState
  refetch: () => void
}

const unpinned = (items: ListPlaceItem[], pinned: ListPlaceItem[]) => {
  const ids = new Set(pinned.map((p) => p.id))
  return items.filter((i) => !ids.has(i.id))
}

const dedupe = (items: ListPlaceItem[]) => {
  const seen = new Set<string>()
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
}

/**
 * Pinned and Recent. While the person is at the panel (`engaged`: the pointer over it or the keyboard's focus inside it), Recent keeps
 * the order it drew, so nothing moves under the pointer or the keyboard; every answer that lands meanwhile (a pin, a
 * task or a board changed) changes only which rows show. Once they leave it, it takes the latest order and reads the
 * list again, so returning to a docked panel shows what was just opened. A cached answer, read before the panel was
 * drawn, is never the order kept. When the first page is read again, the pages loaded after it are read again too,
 * so nothing on them outlives its access.
 */
export function useRecentList(kind: ListPlaceKind, engaged: boolean): RecentRead {
  const first = useQuery(getPanelList, { kind }, { refetchOnMount: 'always' })
  const page = first.data as PanelList | undefined
  const [recent, setRecent] = useState<ListPlaceItem[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [moreError, setMoreError] = useState<unknown>(null)
  const drawn = useRef<ListPlaceItem[] | null>(null)
  /** The latest answer's rows, every loaded page, in the server's order. */
  const fresh = useRef<{ rows: ListPlaceItem[]; cursor: string | null }>({ rows: [], cursor: null })
  const extraPages = useRef(0)
  const generation = useRef(0)
  const holding = useRef(engaged)
  holding.current = engaged
  /** This panel's own read has been drawn: only an order drawn from it is ever kept. */
  const based = useRef(false)

  const fetchedAfterMount = first.isFetchedAfterMount
  const show = useCallback((rows: ListPlaceItem[], cursor: string | null, pinned: ListPlaceItem[], keep: boolean) => {
    fresh.current = { rows, cursor }
    const held = unpinned(holdOrder(keep ? drawn.current : null, dedupe(rows)), pinned)
    drawn.current = held
    setRecent(held)
    setNext(cursor)
  }, [])

  // Before paint, so an answer is never drawn for a frame as an empty list.
  useLayoutEffect(() => {
    if (!page) return
    const gen = ++generation.current
    setMoreError(null)
    const keep = () => based.current && holding.current
    // A cached answer is shown as it is until this panel's own read lands.
    if (!fetchedAfterMount || extraPages.current === 0) {
      show(page.recent, page.nextCursor, page.pinned, keep())
      if (fetchedAfterMount) based.current = true
      return
    }
    const want = extraPages.current
    void (async () => {
      const rows = [...page.recent]
      let cursor = page.nextCursor
      try {
        for (let n = 0; n < want && cursor; n++) {
          const more = await getPanelList({ kind, cursor }) as PanelList
          rows.push(...more.recent)
          cursor = more.nextCursor
        }
      } catch {
        // The later pages could not be read again: show what is known to be current, and let scrolling read on.
        if (gen !== generation.current) return
        extraPages.current = 0
        show(page.recent, page.nextCursor, page.pinned, keep())
        return
      }
      if (gen === generation.current) show(rows, cursor, page.pinned, keep())
    })()
  }, [page, fetchedAfterMount, kind, show])

  // Left: the latest order now, and the list read again for what was opened meanwhile (recording an open refetches
  // nothing, so the move it makes would otherwise wait for the next read).
  const refetch = first.refetch
  const wasEngaged = useRef(engaged)
  useLayoutEffect(() => {
    const left = wasEngaged.current && !engaged
    wasEngaged.current = engaged
    if (!left || !page || !fetchedAfterMount) return
    show(fresh.current.rows, fresh.current.cursor, page.pinned, false)
    void refetch()
  }, [engaged, page, fetchedAfterMount, refetch, show])

  const loadMore = useCallback(() => {
    // Not on a cached answer: its order would be kept in place of this panel's own read.
    if (!next || busy || !page || !fetchedAfterMount) return
    const gen = generation.current
    setBusy(true)
    setMoreError(null)
    getPanelList({ kind, cursor: next })
      .then((answer) => {
        if (gen !== generation.current) return
        const more = answer as PanelList
        extraPages.current += 1
        const rows = [...fresh.current.rows, ...more.recent]
        // The new page goes under what is drawn, whichever order that is.
        show(rows, more.nextCursor, page.pinned, true)
      })
      .catch((err: unknown) => { if (gen === generation.current) setMoreError(err) })
      .finally(() => setBusy(false))
  }, [next, busy, page, fetchedAfterMount, kind, show])

  return {
    error: first.error && !page ? first.error : null,
    loaded: page !== undefined,
    pinned: page?.pinned ?? [],
    recent,
    unanswered: page?.unanswered ?? [],
    hasMore: next !== null,
    loadMore,
    more: { busy, error: moreError, retry: loadMore },
    refetch: () => { void first.refetch() },
  }
}

/** How long typing rests before Find asks HQ. */
export const FIND_REST_MS = 200

export type FindRead = {
  /** The text being searched for, once typing rested; empty when Find is not in use. */
  text: string
  loading: boolean
  error: unknown
  items: ListPlaceItem[]
  unanswered: SiteSilence[]
  hasMore: boolean
  loadMore: () => void
  more: MoreState
  refetch: () => void
}

/** Find (§4 item 2): every item of the kind the viewer can see whose name holds the text, A to Z, page by page. */
export function useFindInPlace(kind: ListPlaceKind, typed: string): FindRead {
  const [text, setText] = useState(typed.trim())
  useEffect(() => {
    const t = typed.trim()
    if (!t) { setText(''); return }
    const timer = setTimeout(() => setText(t), FIND_REST_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const found = useQuery(findInPlace, { kind, text }, { enabled: text !== '' })
  const answer = text ? found.data as FindInPlaceResult | undefined : undefined
  const [extra, setExtra] = useState<{ items: ListPlaceItem[]; next: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [moreError, setMoreError] = useState<unknown>(null)
  const generation = useRef(0)
  useLayoutEffect(() => {
    generation.current += 1
    setExtra(null)
    setMoreError(null)
  }, [answer])

  const next = extra ? extra.next : answer?.nextCursor ?? null
  const loadMore = useCallback(() => {
    if (!next || busy || !text) return
    const gen = generation.current
    setBusy(true)
    setMoreError(null)
    findInPlace({ kind, text, cursor: next })
      .then((page) => {
        if (gen !== generation.current) return
        const more = page as FindInPlaceResult
        setExtra((was) => ({ items: [...(was?.items ?? []), ...more.items], next: more.nextCursor }))
      })
      .catch((err: unknown) => { if (gen === generation.current) setMoreError(err) })
      .finally(() => setBusy(false))
  }, [next, busy, text, kind])

  return {
    text,
    loading: text !== '' && !answer && !found.error,
    error: text && found.error && !answer ? found.error : null,
    items: answer ? dedupe([...answer.items, ...(extra?.items ?? [])]) : [],
    unanswered: answer?.unanswered ?? [],
    hasMore: next !== null,
    loadMore,
    more: { busy, error: moreError, retry: loadMore },
    refetch: () => { void found.refetch() },
  }
}
