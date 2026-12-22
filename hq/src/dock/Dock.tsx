import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useQuery, getConversation } from 'wasp/client/operations'
import { VoiceBar } from '../shared/layouts/VoiceBar'
import { useDock, type DockValue } from './DockContext'
import { RightRail } from './RightRail'
import { DockChat } from './DockChat'
import { DockConversationList } from './DockConversationList'
import { NewInDock, draftKey } from './DockNewView'
import { FoldButton, PhoneMenuButton } from './DockHeader'
import { DockLayer } from './DockLayer'
import { DockPhoneMenu } from './DockPhoneMenu'
import { DockResizeHandle } from './DockResizeHandle'
import { dockClasses, resizable, slidesOver } from './dockLayout'
import { useDockSize } from './dockSize'

/**
 * The right panel and the right rail (polish round 1, f1–f8). It is drawn once, in the root shell, so the thread, its
 * socket subscription, a streaming reply, its scroll and unsent text survive every change of the canvas; so do the
 * list's place, search and scroll and the draft's text, each view kept mounted while another is shown. Its state only
 * moves it: hidden to its rail, beside the page, maximised as the content area; on a phone folded away, or full screen
 * with ⋮ for the menu. Unframed (a page that shows no shell) it stays mounted, hidden. Signed
 * out it is not drawn: everything in it asks HQ about the person, and HQ refuses.
 */
export function Dock({ framed, signedIn }: { framed: boolean; signedIn: boolean }) {
  const dock = useDock()
  const size = useDockSize()
  const { pathname } = useLocation()
  const [menu, setMenu] = useState(false)
  const [listVisited, setListVisited] = useState(false)
  useToggleShortcut(dock)
  useClickOutsideToPutAway(dock && slidesOver(dock.width, dock.position) ? dock : null)
  useEffect(() => { setMenu(false) }, [pathname])
  const listShown = !!dock && dock.position !== 'collapsed' && dock.view === 'list'
  useEffect(() => { if (listShown) setListVisited(true) }, [listShown])
  if (!dock || !signedIn) return null
  const narrow = dock.width === 'narrow'
  const collapsed = dock.position === 'collapsed'
  const maximised = dock.position === 'expanded' && !narrow
  const draggable = framed && resizable(dock.width, dock.position)
  const shownView = collapsed ? null : dock.view
  const canMaximise = !narrow
  return (
    <>
      <aside
        aria-label="Conversation"
        data-testid="dock"
        data-position={dock.position}
        data-view={dock.view}
        data-width={dock.width}
        style={draggable ? { width: size.width } : undefined}
        className={framed ? dockClasses(dock.width, dock.position) : 'hidden'}
      >
        {draggable && <DockResizeHandle size={size} />}
        <div className={collapsed ? 'hidden' : 'flex min-h-0 min-w-0 flex-1 flex-col bg-surface-1'}>
          {/* Full screen on a narrow window, the dock covers the screen's own voice bar. */}
          {!collapsed && narrow && <VoiceBar />}
          {maximised && <MaximisedBar dock={dock} />}
          <div className={shownView === 'chat' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
            <DockChat dock={dock} inSight={shownView === 'chat'} onMenu={() => setMenu(true)} />
          </div>
          {(listVisited || listShown) && (
            <div className={shownView === 'list' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
              <DockConversationList
                visible={shownView === 'list'}
                openId={dock.open?.conversationId ?? null}
                maximised={maximised}
                phoneEnds={narrow ? { start: <FoldButton dock={dock} />, end: <PhoneMenuButton onMenu={() => setMenu(true)} /> } : undefined}
                onChoose={(id, basePath) => dock.openConversation(id, basePath)}
                onNew={(place) => dock.startNew(place)}
                onMaximise={canMaximise ? dock.maximise : undefined}
                onRestore={canMaximise ? dock.restore : undefined}
              />
            </div>
          )}
          {dock.draft && (
            <div className={shownView === 'new' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
              <NewInDock key={draftKey(dock.draft)} draft={dock.draft} inSight={shownView === 'new'} onMenu={() => setMenu(true)} />
            </div>
          )}
        </div>
        {!narrow && <RightRail dock={dock} />}
      </aside>
      {framed && narrow && menu && (
        <DockLayer label="Chat" heading="Chat" narrow onClose={() => setMenu(false)}>
          <DockPhoneMenu dock={dock} onChosen={() => setMenu(false)} />
        </DockLayer>
      )}
    </>
  )
}

/** Maximised (f8), the view is the page: a breadcrumb bar where the screen's was. Back, or ⤡, puts it back beside the page. */
function MaximisedBar({ dock }: { dock: DockValue }) {
  const id = dock.view === 'chat' ? dock.open?.conversationId ?? null : null
  const { data: view } = useQuery(getConversation, { conversationId: id ?? '' }, { enabled: !!id })
  // Until the conversation is read (or when it cannot be), the path says Chat alone.
  const title = dock.view === 'chat' ? (view ? view.title || 'New conversation' : '') : null
  return (
    <div data-testid="dock-maximised-bar" className="flex h-10 shrink-0 items-center gap-3 border-b border-border-subtle bg-surface-1 px-6">
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-auto items-center gap-1.5 text-small leading-[18px]">
        {title === null
          ? <span aria-current="page" className="truncate text-text-muted">Conversations</span>
          : !title
            ? <span aria-current="page" className="text-text-muted">Chat</span>
            : (
              <>
                <span className="text-text-secondary">Chat</span>
                <span aria-hidden className="text-text-muted">/</span>
                <span aria-current="page" title={title} className="truncate text-text-muted">{title}</span>
              </>
            )}
      </nav>
    </div>
  )
}

/** ⌘J (Ctrl+J elsewhere) hides the panel, and brings back the last view. */
function useToggleShortcut(dock: DockValue | null) {
  const latest = useRef(dock)
  latest.current = dock
  const active = dock !== null
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'j' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      e.preventDefault()
      latest.current?.toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}

/**
 * Where a click is still within the panel: the dock itself, its overlays, the glances floating from its rail, and what
 * it opens in front of the page (a menu, a dialog).
 */
const INSIDE = '[data-testid="dock"], [data-dock-layer], [data-testid="shell-panel"], [data-testid="shell-panel-dismiss"], [role="dialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]'

/**
 * On a medium window the panel slides over the page: a click on the page hides it, as it does for the navigation
 * drawer. Beside an open file it does not slide over anything, so a click in the file leaves it where it is.
 */
function useClickOutsideToPutAway(dock: DockValue | null) {
  const latest = useRef(dock)
  latest.current = dock
  const active = dock !== null
  useEffect(() => {
    if (!active) return
    const onDown = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(INSIDE)) return
      latest.current?.setPosition('collapsed')
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [active])
}
