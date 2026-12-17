import { Link, useLocation } from 'react-router'
import { FOCUS_RING, ROW_CHOSEN, ROW_ITEM, Tooltip } from '@agenthix/ui/primitives'
import { YouMenu } from '../shared/components/sidebar/YouMenu'
import { footLinks } from '../shared/components/sidebar/mainNav'
import { useSignedInPerson } from '../shared/components/sidebar/useSignedInPerson'

/** The right rail's top, the window's top-right corner (polish round 1, f7): you (your menu), then Manage for organisation admins. */
export function RailYou() {
  const { username, isAdmin } = useSignedInPerson()
  const { pathname } = useLocation()
  return (
    <>
      <YouMenu username={username} rail />
      {footLinks(isAdmin).map((l) => {
        const active = l.active(pathname)
        return (
          <Tooltip key={l.to} label={l.label} side="left">
            <Link to={l.to} aria-label={l.label} aria-current={active ? 'page' : undefined} className={`flex h-9 w-9 items-center justify-center rounded-lg ${FOCUS_RING} ${active ? ROW_CHOSEN : ROW_ITEM}`}>
              <l.icon size={18} className="shrink-0" />
            </Link>
          </Tooltip>
        )
      })}
    </>
  )
}
