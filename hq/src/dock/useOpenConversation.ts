import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useDockWidth, type DockWidth } from './useDockWidth'
import type { DockDraft, DockPosition, DockValue, DockView, OpenConversation, TaskTarget } from './DockContext'
import { canvasPlaceOf, type PlaceRef } from './startPlace'
import { withViewer } from '../storage/pages/viewer/viewerAddress'
import {
  CONVERSATION_PARAM, FULL_PARAM, conversationParamOf, conversationsSectionOf, fullParamOf, threadAddressOf, withConversation, withFull, type AddressParts,
} from './dockAddress'
import { readDockMemory, rememberDock } from './dockMemory'
import { PANEL_PARAM, RUN_PARAM } from '../shared/context/useShellPanels'

/** The glances' own parameters (`useShellPanels`): opening one is not a move of the canvas. */
const GLANCE_PARAMS = [PANEL_PARAM, RUN_PARAM]

/**
 * The right panel's state, held by the shell (spec §1, §3; polish round 1, G2 and G4): which of its three views is
 * shown (Chat, the Conversations list, New), whether it is shown at all, the open conversation and the draft.
 *
 * - **Opens only when asked, and is remembered** (F3). On load it shows what the person left on this device (on a wide
 *   window; narrower, where it covers the page, it starts hidden); an address that names a conversation opens it in
 *   Chat. It never fills itself: with nothing open, Chat says so.
 * - **The address.** While Chat is shown, the open conversation is `?c=<id>` on whatever page is open; links across hq
 *   drop the query, so it is written back on every location, replacing it so Back is unaffected. Hidden, or another
 *   view shown, the address carries none. A conversation's own address (`/chat/t/<id>`) opens it in Chat and is
 *   replaced at once by the page the person was on (under a data router, `DockGuard` stops it before the canvas leaves).
 * - **Maximised** (`expanded`) is `?full=chat|list`, pushed, so Back restores it beside the page; ⤡ takes it off.
 * - **The draft** is the New view's: one at a time, kept while another view shows, ended by sending or Discard.
 *
 * On a move of the canvas the panel gives way (spec §11): maximised drops back beside the page; on a medium or narrow
 * window, where the open panel covers the canvas, it is hidden. Giving way is not remembered.
 */
export function useOpenConversation(): DockValue {
  const location = useLocation()
  const navigate = useNavigate()
  const width = useDockWidth()
  const widthRef = useRef(width)
  widthRef.current = width
  const [initial] = useState(() => startingState(location, width))
  const [open, setOpen] = useState<OpenConversation | null>(initial.open)
  const openRef = useRef(open)
  const [view, setView] = useState<DockView>(initial.view)
  const viewRef = useRef(view)
  viewRef.current = view
  const [position, setPosition] = useState<DockPosition>(initial.position)
  const positionRef = useRef(position)
  positionRef.current = position
  const [draft, setDraft] = useState<Draft | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const canvas = useRef<AddressParts | null>(null)
  const locationRef = useRef(location)
  locationRef.current = location
  // An address this hook has just asked the router for: until it lands, the address on screen is the one before it.
  const pending = useRef<string | null>(null)
  const chatShown = position !== 'collapsed' && view === 'chat'
  const chatShownRef = useRef(chatShown)
  chatShownRef.current = chatShown


  const setOpenNow = useCallback((next: OpenConversation | null) => {
    openRef.current = next
    setOpen(next)
    rememberDock({ conversationId: next?.conversationId ?? null })
  }, [])
  const reveal = useCallback(() => setPosition((p) => (p === 'collapsed' ? 'docked' : p)), [])
  // Read by the location effect in the same pass, before the state has rendered.
  // An address or a link that names a conversation is asking for it: remembered as the person's own choice.
  const showChatNow = useCallback(() => {
    rememberDock({ shown: true, view: 'chat' })
    setView('chat')
    viewRef.current = 'chat'
    chatShownRef.current = true
    reveal()
  }, [reveal])

  // The address read into the state: on load, on Back, and on every move of the canvas.
  useLayoutEffect(() => {
    const here: AddressParts = { pathname: location.pathname, search: location.search, hash: location.hash }
    pending.current = null
    const thread = threadAddressOf(location.pathname)
    if (thread) {
      setOpenNow({ conversationId: thread.conversationId, basePath: thread.basePath })
      showChatNow()
      navigate(withConversation(canvas.current ?? conversationsSectionOf(thread.basePath), thread.conversationId), { replace: true })
      return
    }
    const full = fullParamOf(location.search)
    if (full && (full === 'list' || conversationParamOf(location.search))) {
      setView(full)
      viewRef.current = full
      chatShownRef.current = full === 'chat'
      setPosition('expanded')
    } else if (positionRef.current === 'expanded') {
      setPosition('docked')
    }
    const named = conversationParamOf(location.search)
    if (named) {
      if (named !== openRef.current?.conversationId) {
        setOpenNow({ conversationId: named, basePath: null })
        showChatNow()
      }
      canvas.current = here
      return
    }
    const current = openRef.current
    if (current && chatShownRef.current) {
      navigate(withConversation(here, current.conversationId), { replace: true, state: location.state })
      return
    }
    canvas.current = here
  }, [location, navigate, setOpenNow, showChatNow])

  // The state written into the address: `?c=` while Chat is shown, none otherwise.
  useLayoutEffect(() => {
    const at = location
    if (threadAddressOf(at.pathname) || pending.current) return
    const named = conversationParamOf(at.search)
    // The refs, not this render's values: the address read just above, in the same pass, may have changed them.
    const current = openRef.current
    const want = chatShownRef.current && current ? current.conversationId : null
    if (named === want) return
    const search = searchWith(at, CONVERSATION_PARAM, want)
    // Chat maximised with no conversation left in sight is not maximised any more.
    const full = !want && fullParamOf(at.search) === 'chat' ? searchWith({ ...at, search }, FULL_PARAM, null) : search
    navigate(`${at.pathname}${full}${at.hash ?? ''}`, { replace: true, state: at.state })
    // Also after every move: the panel may have given way to the page since the address was written.
  }, [open, chatShown, navigate, location])

  useGiveWay(location, widthRef, setPosition)

  const remember = useCallback((shown: boolean, next: DockView) => rememberDock({ shown, view: next }), [])

  const openConversation = useCallback<DockValue['openConversation']>((conversationId, basePath, how) => {
    setOpenNow({ conversationId, basePath })
    showChatNow()
    const at = locationRef.current
    const search = searchWith(at, CONVERSATION_PARAM, conversationId)
    // Picked from the maximised list: Chat takes the page in its place.
    const next = fullParamOf(at.search) ? searchWith({ ...at, search }, FULL_PARAM, 'chat') : search
    pending.current = `${at.pathname}${next}`
    navigate(`${at.pathname}${next}${at.hash ?? ''}`, { replace: how?.replace ?? false, state: at.state })
  }, [navigate, setOpenNow, showChatNow])

  const startNew = useCallback<DockValue['startNew']>((place, agentId, task) => {
    setDraft((was) => ({ place, agentId: agentId ?? null, task: task ?? null, asked: (was?.asked ?? 0) + 1 }))
    setView('new')
    reveal()
    remember(true, 'new')
  }, [reveal, remember])

  const hide = useCallback(() => {
    if (positionRef.current === 'expanded') dropFull(locationRef.current, navigate)
    setPosition('collapsed')
    remember(false, viewRef.current)
  }, [navigate, remember])

  const show = useCallback<DockValue['show']>((next) => {
    if (next === 'new' && !draftRef.current) {
      setDraft({ place: canvasPlaceOf(locationRef.current.pathname), agentId: null, task: null, asked: 1 })
    }
    setView(next)
    reveal()
    remember(true, next)
  }, [reveal, remember])

  const toggleView = useCallback<DockValue['toggleView']>((next) => {
    if (positionRef.current !== 'collapsed' && viewRef.current === next) hide()
    else show(next)
  }, [hide, show])

  const toggle = useCallback(() => {
    if (positionRef.current !== 'collapsed') hide()
    else show(viewRef.current === 'new' && !draftRef.current ? 'chat' : viewRef.current)
  }, [hide, show])

  const maximise = useCallback(() => {
    const at = locationRef.current
    const shownView = viewRef.current === 'list' ? 'list' : 'chat'
    setPosition('expanded')
    pending.current = withFull(at, shownView)
    // At once, not as a transition: on a slow device the address could still be on its way when the person presses
    // Back, and Back would then leave the panel maximised.
    navigate(withFull(at, shownView), { state: at.state, flushSync: true })
  }, [navigate])

  const restore = useCallback(() => {
    dropFull(locationRef.current, navigate)
    setPosition('docked')
  }, [navigate])

  const discard = useCallback(() => {
    setDraft(null)
    if (openRef.current) { setView('chat'); remember(positionRef.current !== 'collapsed', 'chat') } else hide()
  }, [hide, remember])

  // The conversation's own address follows at once and opens it in Chat; switching here would put the old one back first.
  const started = useCallback(() => setDraft(null), [])

  // Not remembered for the next load; the thread says why it cannot be read for as long as it stays open.
  const forget = useCallback(() => rememberDock({ conversationId: null }), [])

  const close = useCallback(() => {
    setOpenNow(null)
    setView('list')
    rememberDock({ conversationId: null, view: 'list' })
  }, [setOpenNow])

  const dockDraft = useMemo<DockDraft | null>(() => (draft ? { ...draft, discard, started } : null), [draft, discard, started])

  return useMemo(
    () => ({ open, draft: dockDraft, width, view, openConversation, startNew, close, forget, position, setPosition, show, toggleView, toggle, maximise, restore }),
    [open, dockDraft, width, view, openConversation, startNew, close, forget, position, show, toggleView, toggle, maximise, restore],
  )
}

/** A new conversation being written: where, and with which agent if one was asked for. */
interface Draft {
  place: PlaceRef
  agentId: string | null
  task: TaskTarget | null
  /** Counts each ask, so asking again while the draft shows can bring the caret back to its box. */
  asked: number
}

/** On load: what the address names, else what this device remembers (shown only on a wide window). */
function startingState(at: AddressParts, width: DockWidth): { open: OpenConversation | null; view: DockView; position: DockPosition } {
  const named = threadAddressOf(at.pathname)?.conversationId ?? conversationParamOf(at.search)
  const full = fullParamOf(at.search)
  if (named) {
    rememberDock({ shown: true, view: 'chat', conversationId: named })
    return { open: { conversationId: named, basePath: null }, view: 'chat', position: full === 'chat' ? 'expanded' : 'docked' }
  }
  const memory = readDockMemory()
  const open = memory.conversationId ? { conversationId: memory.conversationId, basePath: null } : null
  if (full === 'list') return { open, view: 'list', position: 'expanded' }
  // A draft is not kept across a reload, so New comes back as Chat.
  const view = memory.view === 'new' ? 'chat' : memory.view
  return { open, view, position: memory.shown && width === 'wide' ? 'docked' : 'collapsed' }
}

/**
 * Takes the maximised view off the address, replacing it: ⤡ is never a step back through history, which may hold
 * several maximised addresses (the list, then a conversation picked in it). The browser's Back restores it too.
 */
function dropFull(at: AddressParts & { state?: unknown }, navigate: ReturnType<typeof useNavigate>) {
  if (!fullParamOf(at.search)) return
  navigate(withFull(at, null), { replace: true, state: at.state })
}

/**
 * A move of the canvas (its own address, without the panel's `?c=` and `?full=`, nor the file viewer over it): the panel
 * gives way. Wide, maximised drops back beside the page; narrower, where the open panel covers the page, it is hidden.
 */
function useGiveWay(location: AddressParts, widthRef: { current: DockWidth }, setPosition: (update: (p: DockPosition) => DockPosition) => void) {
  const canvasKey = threadAddressOf(location.pathname) ? null : canvasKeyOf(location)
  const lastCanvasKey = useRef(canvasKey)
  useEffect(() => {
    const before = lastCanvasKey.current
    if (canvasKey === null || before === canvasKey) return
    lastCanvasKey.current = canvasKey
    // Arriving maximised (`/chat` opens the list so) is not leaving it.
    if (before === null || fullParamOf(location.search)) return
    if (widthRef.current === 'wide') setPosition((p) => (p === 'expanded' ? 'docked' : p))
    else setPosition(() => 'collapsed')
  }, [canvasKey, widthRef, setPosition, location.search])
}

/**
 * The canvas's own address: without the panel's `?c=` and `?full=`, the file viewer over it, nor a glance floating
 * from the right rail (Notifications, Runs), which narrows nothing.
 */
function canvasKeyOf(at: AddressParts): string {
  const params = new URLSearchParams(withViewer(at.search, null))
  for (const name of [CONVERSATION_PARAM, FULL_PARAM, ...GLANCE_PARAMS]) params.delete(name)
  return `${at.pathname}?${params.toString()}${at.hash ?? ''}`
}

/** The address's query with one parameter set, or taken off when `value` is null. */
function searchWith(at: AddressParts, name: string, value: string | null): string {
  const params = new URLSearchParams(at.search)
  if (value) params.set(name, value)
  else params.delete(name)
  const query = params.toString()
  return query ? `?${query}` : ''
}
