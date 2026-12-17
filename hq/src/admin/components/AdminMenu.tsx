import { Link, useLocation } from 'react-router'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { NavItem } from '../../shared/components/sidebar/NavItem'
import { PanelBody, PanelChrome, PanelHeader } from '../../shared/components/slot/PanelChrome'
import { useOrgAdminState } from '../useOrgAdminState'
import { ADMIN_MENU, entryActive, type AdminMenuGroup } from '../adminMenu'

/** The heading of Manage's menu, in the panel slot and in the phone's drawer. */
export const MANAGE_ORGANISATION = 'Manage organisation'

function Group({ group, pathname, onNavigate }: { group: AdminMenuGroup; pathname: string; onNavigate?: () => void }) {
  const [only] = group.entries
  if (group.entries.length === 1 && only.label === group.heading) {
    return <NavItem to={only.to} label={only.label} icon={group.icon} active={entryActive(only, pathname)} collapsed={false} onClick={onNavigate} />
  }
  return (
    <div className="pt-3">
      <h2 className="px-2 pb-1 text-micro font-medium uppercase tracking-wide text-text-muted">{group.heading}</h2>
      {group.entries.map(e => {
        const active = entryActive(e, pathname)
        return (
          <Link
            key={e.to}
            to={e.to}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={`block rounded-lg px-2 py-1.5 text-body ${FOCUS_RING_INSET} ${active ? ROW_CHOSEN : ROW_ITEM}`}
          >
            {e.label}
          </Link>
        )
      })}
    </div>
  )
}

/** What an admin manages, group by group, the page they are on marked. */
export function AdminMenuList({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  return (
    <div data-testid="admin-menu" className="space-y-0.5">
      {ADMIN_MENU.map(g => <Group key={g.heading} group={g} pathname={pathname} onNavigate={onNavigate} />)}
    </div>
  )
}

/**
 * Manage organisation's menu, in the panel slot beside the left rail (polish round 2, R2.1), where a place's panel sits:
 * headed "Manage organisation", always docked on its pages, so it has no keep-open. There is no way back of its own:
 * a left-rail place, Back, or the lit Manage leaves. Someone who is not an admin sees no menu; the page says why.
 */
export function AdminPanel() {
  const state = useOrgAdminState()
  if (state !== 'admin') return null
  return (
    <PanelChrome label={`${MANAGE_ORGANISATION} menu`}>
      <PanelHeader keepsOpen={false} name={<h2 className="truncate px-1 py-1 text-body font-medium text-text-primary">{MANAGE_ORGANISATION}</h2>} />
      <PanelBody><AdminMenuList /></PanelBody>
    </PanelChrome>
  )
}
