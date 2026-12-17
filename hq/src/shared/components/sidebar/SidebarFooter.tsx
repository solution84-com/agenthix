import { ShellPanelRows } from '../../layouts/ShellPanelButtons'
import { MainNavLink, footLinks } from './mainNav'
import { YouMenu } from './YouMenu'
import { useSignedInPerson } from './useSignedInPerson'

/**
 * The phone drawer's foot, below the places, in the right rail's order (polish round 1, 3.4): you, Manage for
 * organisation admins, then Notifications and Runs as rows, their counts in words. On a computer the right rail holds
 * them, and the left rail has no foot.
 */
export function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  const { username, isAdmin } = useSignedInPerson()

  return (
    <div data-testid="sidebar-foot" className="shrink-0 border-t border-border-subtle flex flex-col px-2 pt-1.5 pb-2.5">
      <YouMenu username={username} rail={false} onNavigate={onNavigate} />
      {footLinks(isAdmin).map((l) => <MainNavLink key={l.to} link={l} rail={false} onNavigate={onNavigate} />)}
      <ShellPanelRows onOpen={() => onNavigate?.()} />
    </div>
  )
}
