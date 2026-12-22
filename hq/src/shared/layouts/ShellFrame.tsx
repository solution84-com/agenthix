import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { AppSidebar } from '../components/AppSidebar'
import { useNavDrawer } from '../context/NavDrawerContext'
import { useIsMobile } from '../hooks/useIsMobile'
import { useDockWidth } from '../../dock/useDockWidth'
import { ScreenBar, documentTitle, type Breadcrumb } from './ScreenBar'
import { MobileHeader } from './MobileHeader'
import { ShellPanelHost } from './ShellPanelHost'
import { VoiceBar } from './VoiceBar'
import { PhoneActionsProvider } from './phoneActions'
import { BRANDING } from '@agenthix/core'
import { FrameLine, type FrameLineLink } from '@agenthix/ui/attention'
import type { PlaceNav } from './placeNavTypes'
import { isAdminPath } from '../../admin/adminPaths'
import { AdminGate } from '../../admin/components/AdminGate'
import { ShellFileViewer } from '../../storage/pages/viewer/FileViewerHost'

interface ShellFrameProps {
  children: ReactNode
  /** False while the page shows no shell: only the children are drawn, at the same place in the tree. */
  framed: boolean
  breadcrumbs: Breadcrumb[]
  screenBarRight?: ReactNode
  /** Below `lg`, in place of the standard header. */
  mobileHeader?: ReactNode
  /** The docked conversation, on the right of the screen. Drawn whether framed or not, so it is never remounted. */
  dock?: ReactNode
  /** The conversation is expanded over the screen: the screen stays mounted, out of sight, beside the navigation. */
  screenHidden?: boolean
  /** The place the screen is in: the panel slot shows its panel (navigation spec R2). */
  placeNav?: PlaceNav | null
  /** The screen draws its own top bar in place of the screen bar (the workspace view); everything else of the frame stays. */
  ownBar?: boolean
  /** The frame line's words: the state of HQ as a whole (not answering, read-only during a move, the demo), one at a time. */
  frameLine?: ReactNode
  /** A link at the end of the frame line: the demo's to the guide. */
  frameLineLink?: FrameLineLink | null
}

/**
 * The frame every screen shares: the rail on the left (with the panel slot beside it), then the
 * screen — its bar, then its content — and on the right the docked conversation.
 * The Notifications and Runs panels float from the right rail, over the dock and the screen. On a narrow window the frame
 * stacks, so the conversation's pill sits below the screen.
 *
 * Unframed, the two wrappers stay (as `display: contents`) and the frame's parts are
 * left out, so the children keep their place and are never remounted when a page
 * starts or stops showing the shell.
 */
export function ShellFrame({ children, framed, breadcrumbs, screenBarRight, mobileHeader, dock, screenHidden = false, placeNav = null, ownBar = false, frameLine = null, frameLineLink = null }: ShellFrameProps) {
  const wide = useDockWidth() === 'wide'
  const screenColumn = useRef<HTMLDivElement>(null)
  const { open, closeDrawer } = useNavDrawer()
  const phone = useIsMobile()
  const { pathname } = useLocation()
  // Managing the organisation is inside the shell (polish round 2, R2.1): both rails, its menu in the panel slot, the
  // dock and the glances as anywhere. Only its page is behind a role check (`AdminGate`); the frame is drawn for it
  // whatever the page publishes, so the gate's own words have a frame.
  const inAdmin = isAdminPath(pathname)
  const drawn = framed || inAdmin

  useEffect(() => {
    closeDrawer()
  }, [pathname, closeDrawer])

  // Behind the phone's open drawer nothing takes focus or a press. Only once the drawer has taken the focus: what opened
  // it, in the page, must still be able to hold it for the drawer to know where to give it back.
  const [drawerShown, setDrawerShown] = useState(false)
  useEffect(() => { setDrawerShown(open) }, [open])
  const behind = drawn && phone && open && drawerShown

  const tabTitle = documentTitle(breadcrumbs)
  useEffect(() => {
    if (!drawn) return
    document.title = tabTitle
    return () => { document.title = documentTitle([]) }
  }, [drawn, tabTitle])

  const mobileTitle = breadcrumbs.length ? breadcrumbs[breadcrumbs.length - 1].label : BRANDING.displayName

  const mainNav = (
    // The full-screen workspace view (`ownBar`) keeps the page's whole width: no slot.
    <AppSidebar placeNav={placeNav} wide={wide} screenColumn={screenColumn} noSlot={ownBar} />
  )

  return (
    <PhoneActionsProvider>
      <div className={drawn ? 'relative flex h-screen w-full bg-surface-0 overflow-hidden max-md:flex-col' : 'contents'}>
        {drawn && open && (
          <div
            data-testid="nav-drawer-backdrop"
            onClick={closeDrawer}
            className="fixed inset-0 z-30 bg-scrim lg:hidden"
          />
        )}

        {drawn && mainNav}

        <div
          ref={screenColumn}
          data-testid="shell-screen"
          inert={behind}
          className={drawn ? `relative flex-col flex-1 min-w-0 min-h-0 overflow-hidden bg-surface-1 ${screenHidden ? 'hidden' : 'flex'}` : 'contents'}
        >
          {drawn && (mobileHeader ?? <MobileHeader title={mobileTitle} />)}
          {drawn && !ownBar && <ScreenBar breadcrumbs={breadcrumbs} right={screenBarRight} placeNav={placeNav} />}
          {drawn && <VoiceBar />}
          {/* The frame line, under the bar and the call bar: its own row while it shows (none otherwise), so it never covers a control. */}
          {drawn && frameLine && <div data-testid="frame-line-row" className="shrink-0"><FrameLine link={frameLineLink}>{frameLine}</FrameLine></div>}
          {/*
            While the frame line shows, the content and the file viewer start below it: the viewer covers this box, not
            the line. Otherwise the box is `contents` and the viewer covers the whole screen, as it always has. Only the
            class changes, so the screen is never remounted when the line comes or goes.
          */}
          <div data-testid="shell-content" className={drawn && frameLine ? 'relative flex min-h-0 min-w-0 flex-1 flex-col' : 'contents'}>
            {inAdmin ? <AdminGate>{children}</AdminGate> : children}
            {/* A file or an artefact opened where it was mentioned, in its own full-screen view. */}
            {framed && <ShellFileViewer />}
          </div>
        </div>
        {/* Floating from the right rail, over the dock or the screen, so outside the screen. */}
        {drawn && <ShellPanelHost fromRightRail />}
        <div className="contents" inert={behind}>{dock}</div>
      </div>
    </PhoneActionsProvider>
  )
}
