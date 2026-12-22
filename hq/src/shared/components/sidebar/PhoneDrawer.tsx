import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useNavDrawer } from '../../context/NavDrawerContext'
import { TOP_BAR_BUTTON } from '../../layouts/topBarStyles'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { AgentsLayer } from '../slot/AgentsLayer'
import { useRememberedPlaces } from '../slot/PanelSlot'
import { CloseDrawerButton, PHONE_LAYER_HEAD } from '../slot/PhoneLayer'
import { PhoneLayerContext, SlotPanelContext, type PhoneLayerApi, type PhoneSwitcher, type SlotPanelApi } from '../slot/SlotContext'
import { SLOT_PANELS } from '../slot/slotPanels'
import { AGENTS_LAYER, phoneLayerOfPlace } from '../slot/phoneLayers'
import type { SlotPlace } from '../slot/slotState'
import { MainNavList } from './mainNav'
import { OrgSwitcher } from './OrgSwitcher'
import { SidebarFooter } from './SidebarFooter'
import { useDrawerFocus } from './useDrawerFocus'
import { useDrawerBack } from './useDrawerBack'
import { isAdminPath } from '../../../admin/adminPaths'
import { AdminMenuList, MANAGE_ORGANISATION } from '../../../admin/components/AdminMenu'
import { useOrgAdminState } from '../../../admin/useOrgAdminState'

/** The drawer slides for this long (`duration-300`); its second layer stays drawn until it is out of sight. */
const SLIDE_MS = 300

const NOOP = () => {}

function layerPanel(layer: string): ComponentType | undefined {
  return layer === AGENTS_LAYER ? AgentsLayer : SLOT_PANELS[layer]
}

/** Something else has Esc first: a dialog, a menu or a pop-up opened from the drawer (New project, your menu). */
const escTakenElsewhere = () => !!document.querySelector('[aria-modal="true"], [role="alertdialog"], [role="menu"]')

const opensHere = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

/**
 * The phone's one drawer (places.md §5): 300 px from the left over the dimmed page. Its first layer is the organisation
 * switcher with ✕, the places as 44 px rows (a chevron where the place has a panel), in Manage organisation its sections,
 * and the foot (you, Manage, Notifications and Runs). A row with a chevron opens that place's panel, the same one the slot draws on a computer, as the
 * second layer with ‹ back; a space's or project's switcher replaces that layer, never adding a third (L15). Choosing
 * a section or an item closes the drawer (L17); ‹ back, the system back gesture and Esc go back one layer, ✕ and the dimmed
 * page close it (L17b).
 * The second layer is drawn only while the drawer is open, so it is read from the server for the viewer on every open (R3).
 */
export function PhoneDrawer({ placeNav, pageOwner, pathname }: {
  placeNav: PlaceNav | null
  pageOwner: SlotPlace | null
  pathname: string
}) {
  const { open, closeDrawer, layer, setLayer } = useNavDrawer()
  const { remembered, forgetFor } = useRememberedPlaces(pageOwner, placeNav)
  const [switcher, setSwitcher] = useState<PhoneSwitcher | null>(null)
  const [dialog, setDialog] = useState<ReactNode>(null)
  const [drawn, setDrawn] = useState(open)
  // Going back: what opened the layer left, for the focus to return to.
  const returnTo = useRef<string | null>(null)

  useEffect(() => { setSwitcher(null) }, [layer, open])
  useEffect(() => {
    if (open) { setDrawn(true); return }
    const t = setTimeout(() => setDrawn(false), SLIDE_MS)
    return () => clearTimeout(t)
  }, [open])

  const back = useCallback(() => {
    if (switcher) { returnTo.current = '[data-opens-switcher]'; setSwitcher(null) }
    else if (layer) { returnTo.current = `[data-opens-layer="${layer}"]`; setLayer(null) }
    else closeDrawer()
  }, [switcher, layer, setLayer, closeDrawer])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || escTakenElsewhere()) return
      e.preventDefault()
      back()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, back])

  useDrawerBack(open, !!(switcher || layer), back)

  const phoneApi = useMemo<PhoneLayerApi>(() => ({ back, close: closeDrawer, showSwitcher: setSwitcher }), [back, closeDrawer])

  const shown = drawn && layer ? layer : null
  const navRef = useRef<HTMLElement>(null)
  useDrawerFocus(navRef, open, `${shown ?? ''}:${switcher ? 'switcher' : ''}`, returnTo)
  const Panel = shown ? layerPanel(shown) : undefined
  const owns = !!shown && phoneLayerOfPlace(pageOwner) === shown
  const api: SlotPanelApi | null = shown ? {
    place: shown,
    mode: 'drawer',
    pageNav: owns ? placeNav : null,
    pathname: owns ? pathname : '',
    remembered: remembered[shown] ?? null,
    forget: forgetFor(shown),
    keepOpen: { pressed: false, available: false, toggle: NOOP },
    hold: NOOP,
    showDialog: setDialog,
  } : null

  // After the link has heard the click, as in `SlotPanelChrome`: closing takes the switcher away.
  const closeOnChoice = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as Element).closest('a[href]') && opensHere(e)) closeDrawer()
  }

  return (
    <>
      <nav
        ref={navRef}
        tabIndex={-1}
        aria-label="Main"
        inert={!open}
        data-layer={shown ? (switcher ? 'switcher' : 'panel') : 'places'}
        className={`fixed inset-y-0 left-0 z-40 flex h-full w-[300px] max-w-[85vw] shrink-0 flex-col overflow-hidden border-r border-border-subtle bg-surface-0 outline-none transition-transform duration-300 ${open ? 'translate-x-0 shadow-pop' : '-translate-x-full'}`}
      >
        {shown && api && Panel ? (
          <PhoneLayerContext.Provider value={phoneApi}>
            {switcher ? (
              <div role="group" aria-label={switcher.title} onClick={closeOnChoice} className="flex min-h-0 flex-1 flex-col">
                <div className={PHONE_LAYER_HEAD}>
                  <button type="button" onClick={back} aria-label="Back" className={TOP_BAR_BUTTON}><ChevronLeft size={18} aria-hidden /></button>
                  <span className="min-w-0 flex-1 truncate px-1 text-h3 font-medium text-text-primary">{switcher.title}</span>
                  <CloseDrawerButton onClose={closeDrawer} />
                </div>
                {switcher.list}
              </div>
            ) : (
              <SlotPanelContext.Provider key={shown} value={api}><Panel /></SlotPanelContext.Provider>
            )}
          </PhoneLayerContext.Provider>
        ) : (
          <>
            <div className="flex h-14 shrink-0 items-center gap-1 pr-1">
              <div className="min-w-0 flex-1"><OrgSwitcher collapsed={false} onNavigate={closeDrawer} /></div>
              <CloseDrawerButton onClose={closeDrawer} />
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-2">
              <MainNavList rail={false} onNavigate={closeDrawer} onOpenLayer={setLayer} />
              {isAdminPath(pathname) && <ManageSection onNavigate={closeDrawer} />}
            </div>
            <SidebarFooter onNavigate={closeDrawer} />
          </>
        )}
      </nav>
      {dialog}
    </>
  )
}

/**
 * In Manage organisation, the drawer lists its sections after the places, the one open lit (polish round 2, R2.1, page
 * 4): one drawer, never a second admin drawer with a way back of its own. Only for an organisation admin.
 */
function ManageSection({ onNavigate }: { onNavigate: () => void }) {
  const admin = useOrgAdminState() === 'admin'
  const ref = useRef<HTMLElement>(null)
  // Below every place, it would open out of sight: the drawer opens on it, the places a scroll up.
  useEffect(() => { if (admin) ref.current?.scrollIntoView?.({ block: 'start' }) }, [admin])
  if (!admin) return null
  return (
    <section ref={ref} aria-label={MANAGE_ORGANISATION} data-testid="drawer-manage" className="mt-1.5 border-t border-border-subtle px-1 pb-2 pt-2">
      <h2 className="px-2 pb-1 text-small font-medium text-text-primary">{MANAGE_ORGANISATION}</h2>
      <AdminMenuList onNavigate={onNavigate} />
    </section>
  )
}
