import { Link, useLocation } from 'react-router'
import { FOCUS_RING, ROW_CHOSEN, ROW_ITEM, Tooltip } from '@agenthix/ui/primitives'
import { YouMenu } from '../shared/components/sidebar/YouMenu'
import { footLinks } from '../shared/components/sidebar/mainNav'
import { useSignedInPerson } from '../shared/components/sidebar/useSignedInPerson'
import { cameFromBeforeManage } from '../admin/manageReturn'

/**
 * The right rail's top, the window's top-right corner (polish round 1, f7): you (your menu), then Manage for organisation
 * admins, lit inside Manage organisation; pressed while lit it returns to the page the person came from (R2.1).
 */
export function RailYou() {
  const { username, isAdmin } = useSignedInPerson()
  const { pathname } = useLocation()
  return (
    <>
      <YouMenu username={username} rail />
      {footLinks(isAdmin).map((l) => {
        const active = l.active(pathname)
        // Lit, Manage takes the person back to the page they came from, as a lit view on this rail puts its panel away.
        const to = active ? cameFromBeforeManage() : l.to
        return (
          <Tooltip key={l.to} label={active ? `${l.label} · press to leave` : l.label} side="left">
            <Link to={to} aria-label={active ? `${l.label}, leave` : l.label} aria-current={active ? 'page' : undefined} className={`flex h-9 w-9 items-center justify-center rounded-lg ${FOCUS_RING} ${active ? ROW_CHOSEN : ROW_ITEM}`}>
              <l.icon size={18} className="shrink-0" />
            </Link>
          </Tooltip>
        )
      })}
    </>
  )
}
