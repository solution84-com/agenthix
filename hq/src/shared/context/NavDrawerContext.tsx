import { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from 'react'

/**
 * The phone's one drawer (places.md §5): open or not, and its second layer, the place whose panel it shows (a slot
 * place's id, or `agents`), or null for the places themselves.
 */
interface NavDrawerValue {
  open: boolean
  /** Opens the drawer on the places, or straight on one place's panel (a place's ⋯ › its menu). */
  openDrawer: (layer?: string | null) => void
  closeDrawer: () => void
  toggleDrawer: () => void
  layer: string | null
  setLayer: (layer: string | null) => void
}

const NavDrawerContext = createContext<NavDrawerValue>({
  open: false, openDrawer: () => {}, closeDrawer: () => {}, toggleDrawer: () => {}, layer: null, setLayer: () => {},
})

export function NavDrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [layer, setLayer] = useState<string | null>(null)
  const openDrawer = useCallback((at: string | null = null) => {
    setLayer(typeof at === 'string' ? at : null)
    setOpen(true)
  }, [])
  const closeDrawer = useCallback(() => setOpen(false), [])
  const toggleDrawer = useCallback(() => setOpen((o) => {
    if (!o) setLayer(null)
    return !o
  }), [])
  const value = useMemo(
    () => ({ open, openDrawer, closeDrawer, toggleDrawer, layer, setLayer }),
    [open, openDrawer, closeDrawer, toggleDrawer, layer],
  )
  return <NavDrawerContext.Provider value={value}>{children}</NavDrawerContext.Provider>
}

export function useNavDrawer() {
  return useContext(NavDrawerContext)
}
