import { useEffect, useRef, useState } from 'react'
import { useShellPanels, type ShellPanel } from '../context/useShellPanels'
import { useIsMobile } from '../hooks/useIsMobile'
import { NotificationPanel } from '../components/NotificationPanel/NotificationPanel'
import { RunsPanelList } from '../components/RunsPanel/RunsPanelList'
import { RunsPanelSession } from '../components/RunsPanel/RunsPanelSession'
import { QuestionsPanel } from '../../questions/components/QuestionsPanel'
import { ApprovalRequestView } from '../components/NotificationPanel/ApprovalRequestView'

const LABELS: Record<ShellPanel, string> = { questions: 'Questions', notifications: 'Notifications', runs: 'Runs' }

/**
 * Shows the open Questions, Notifications or Runs panel. From the right rail (polish round 1, f6) it floats against the rail,
 * full height, over the docked conversation or the screen, so nothing narrows for a glance; clicking outside it or
 * pressing Escape closes it, and the screen beneath was never left. In the admin area, which has no right rail, it
 * lies against the screen's left edge. On a small screen it fills the screen.
 *
 * Tapping a waiting tool request in Notifications or Runs opens it in the panel itself, in place
 * of its list, with one header row back to it.
 */
export function ShellPanelHost({ fromRightRail = false }: { fromRightRail?: boolean }) {
  const { activePanel, runSessionId, close } = useShellPanels()
  const isMobile = useIsMobile()
  const [request, setRequest] = useState<{ panel: string; taskKey: string } | null>(null)
  // A request belongs to the panel it was opened from; switching panels or closing drops it.
  const shownRequest = request && request.panel === activePanel ? request : null
  useEffect(() => { if (request && request.panel !== activePanel) setRequest(null) }, [request, activePanel])

  useEffect(() => {
    if (!activePanel) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activePanel, close])

  // The keyboard goes into the panel with the person, and back to where it was once the panel is closed.
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!activePanel) return
    const before = document.activeElement
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return
        // On a phone it was a row of the menu, which has closed: the menu's own button then.
        const back = before instanceof HTMLElement && before !== document.body && before.isConnected ? before : document.querySelector<HTMLElement>('button[aria-label^="Open menu"]')
        back?.focus({ preventScroll: true })
      })
    }
  }, [activePanel])

  if (!activePanel) return null

  const label = LABELS[activePanel]
  const openRequest = (taskKey: string) => setRequest({ panel: activePanel, taskKey })
  const content = shownRequest
    ? <ApprovalRequestView taskKey={shownRequest.taskKey} from={label} onBack={() => setRequest(null)} />
    : activePanel === 'questions' ? <QuestionsPanel />
    : activePanel === 'notifications'
      ? <NotificationPanel onOpenRequest={openRequest} />
      : runSessionId ? <RunsPanelSession sessionId={runSessionId} /> : <RunsPanelList onOpenRequest={openRequest} />

  if (isMobile) {
    return (
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-label={label}
        data-testid="shell-panel"
        className="outline-none fixed inset-0 z-50 bg-surface-1 flex flex-col overflow-hidden"
      >
        {content}
      </div>
    )
  }

  // The right rail is 56 px (w-14), at the app's right edge; the click-away layer leaves it free.
  const layer = fromRightRail ? 'left-0 right-14' : 'left-0 right-0'
  const panel = fromRightRail ? 'right-14 border-l' : 'left-0 border-r'
  return (
    <>
      <div data-testid="shell-panel-dismiss" onClick={close} className={`absolute inset-y-0 z-30 bg-text-muted/10 ${layer}`} />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-label={label}
        data-testid="shell-panel"
        className={`outline-none absolute inset-y-0 z-30 ${panel} w-[420px] max-w-full bg-surface-1 border-border shadow-pop flex flex-col overflow-hidden`}
      >
        {content}
      </div>
    </>
  )
}
