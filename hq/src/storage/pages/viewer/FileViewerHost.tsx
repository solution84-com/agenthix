import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDockWidth } from '../../../dock/useDockWidth'
import { useDock } from '../../../dock/DockContext'
import type { ViewerTarget } from './viewerAddress'

// Loaded when an artefact is first opened: the view carries a whole conversation's thread for its Chat panel.
const ArtefactViewer = lazy(() => import('../../../artefacts/components/ArtefactViewer').then(m => ({ default: m.ArtefactViewer })))
const PlaceArtefactViewer = lazy(() => import('../../../placeArtefacts/components/PlaceArtefactViewer').then(m => ({ default: m.PlaceArtefactViewer })))
// The same for a file's full-screen view: its Chat is the same pinned conversation.
const FileView = lazy(() => import('./FileView').then(m => ({ default: m.FileView })))
import { useFileViewer } from './useFileViewer'

/**
 * The shell's view of a file or an artefact opened from elsewhere (artefacts spec section 6): each in its own
 * full-screen view, a layer over the whole window, the rail and the chat included. The shell draws it once, inside the
 * screen; what it shows is the address's `?open=`.
 */
export function ShellFileViewer() {
  return <FileViewerHost />
}

export function FileViewerHost() {
  const { target, open, close, openedHere } = useFileViewer()
  const phone = useDockWidth() === 'narrow'
  const dock = useDock()
  // A conversation to open once the artefact's view has closed: opened in the same tick, the dock would navigate from
  // the address that still names the artefact, and put it back.
  const thenOpen = useRef<string | null>(null)
  useEffect(() => {
    if (target || !thenOpen.current) return
    const conversationId = thenOpen.current
    thenOpen.current = null
    dock?.openConversation(conversationId, null)
  }, [target, dock])

  if (!target) return null
  if (target.kind === 'artefact') {
    const closeThenOpen = (conversationId: string | null) => {
      thenOpen.current = conversationId
      close()
    }
    return <ArtefactLayer target={target} phone={phone} open={open} close={closeThenOpen} openedHere={openedHere} />
  }
  if (target.kind === 'placeArtefact') {
    return (
      <Layer label="Artefact" testId="artefact-layer">
        <PlaceArtefactViewer target={target} phone={phone} onClose={close} onShow={open} />
      </Layer>
    )
  }
  return <FileLayer target={target} phone={phone} open={open} close={close} />
}

/** An artefact's own view (artefacts spec section 6): a layer over the whole window, the rail and the chat included. */
function ArtefactLayer({ target, phone, open, close, openedHere }: {
  target: Extract<ViewerTarget, { kind: 'artefact' }>
  phone: boolean
  open: (target: ViewerTarget) => void
  /** Closes the view, then opens the conversation named in the dock, if any. */
  close: (thenConversation: string | null) => void
  openedHere: boolean
}) {
  // Opened from a link, there is no page of the person's own under it: Close goes to the artefact's conversation.
  const closeArtefact = (conversationId: string | null) => close(openedHere ? null : conversationId)
  return (
    <Layer label="Artefact" testId="artefact-layer">
      <ArtefactViewer
        target={target} phone={phone} onClose={closeArtefact} onShow={next => open(next)}
        onOpenConversation={(id) => close(id)}
      />
    </Layer>
  )
}

/** A file's full-screen view (artefacts spec section 6): the same layer as an artefact's, over the whole window. */
function FileLayer({ target, phone, open, close }: {
  target: Exclude<ViewerTarget, { kind: 'artefact' | 'placeArtefact' }>
  phone: boolean
  open: (target: ViewerTarget) => void
  close: () => void
}) {
  return (
    <Layer label="File" testId="file-layer">
      <FileView target={target} phone={phone} onClose={close} onOpen={open} />
    </Layer>
  )
}

/** The layer itself, over the whole window: it takes the keyboard's focus as it opens, and gives it back as it closes. */
function Layer({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  const region = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = document.activeElement
    region.current?.focus({ preventScroll: true })
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }) }
  }, [])
  return createPortal(
    <section
      ref={region}
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      className="fixed inset-0 z-50 flex min-h-0 flex-col bg-surface-1 outline-none"
    >
      <Suspense fallback={<p role="status" className="px-4 py-6 text-small text-text-muted">Opening…</p>}>
        {children}
      </Suspense>
    </section>,
    document.body,
  )
}
