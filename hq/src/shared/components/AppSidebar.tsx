import type { RefObject } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import type { PlaceNav } from '../layouts/placeNavTypes'
import { MainNavList } from './sidebar/mainNav'
import { SidebarFooter } from './sidebar/SidebarFooter'
import { OrgSwitcher } from './sidebar/OrgSwitcher'
import { PhoneDrawer } from './sidebar/PhoneDrawer'
import { PanelSlotContext } from './slot/SlotContext'
import { PanelSlotPanels, useRailSlot } from './slot/PanelSlot'

interface AppSidebarProps {
  /** The place the page hands the shell (a project, your space or an agent's page), or the space of its address. */
  placeNav?: PlaceNav | null
  /** A wide window (1280 px and wider): a panel may be kept open beside the rail (P13). */
  wide?: boolean
  /** The screen column, measured for the room a docked panel leaves the main view (P14). */
  screenColumn?: RefObject<HTMLElement | null>
  /** No panel slot (the admin area's own frame). */
  noSlot?: boolean
}

/**
 * The app's main navigation, which never goes away. On a wide screen a slim rail: the organisation, the places in
 * three groups (icons, each named by a tooltip), then the foot: Manage, Notifications, Runs and you; beside it the one
 * panel slot (`slot/`), which the shell owns and fills with the panel of the place chosen. Below `lg` it is the phone's
 * one drawer (`PhoneDrawer`): the places as rows, and a place's panel as its second layer.
 */
export function AppSidebar({ placeNav = null, wide = true, screenColumn, noSlot = false }: AppSidebarProps) {
  const rail = !useIsMobile()
  const { slot, pageOwner, pathname } = useRailSlot({ wide, column: screenColumn, pageNav: placeNav })
  const slotShown = rail && !noSlot

  if (!rail) return <PhoneDrawer placeNav={placeNav} pageOwner={pageOwner} pathname={pathname} />

  return (
    <PanelSlotContext.Provider value={slotShown ? slot : null}>
      <nav aria-label="Main" className="static h-full w-14 shrink-0 flex flex-col overflow-hidden border-r border-border-subtle bg-surface-0">
        <div className="shrink-0 pt-3 pb-1">
          <OrgSwitcher collapsed />
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto overflow-x-hidden p-2">
          <MainNavList rail />
        </div>
        <SidebarFooter rail />
      </nav>
      {slotShown && <PanelSlotPanels slot={slot} pageNav={placeNav} pathname={pathname} pageOwner={pageOwner} />}
    </PanelSlotContext.Provider>
  )
}
