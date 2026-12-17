import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { isAdminPath } from './adminPaths'

const KEY = 'manage-came-from'

/**
 * Where the person was before Manage organisation (polish round 2, R2.1), so the lit Manage takes them back there, as
 * a lit right-rail item puts away what it opened. Kept for this browser tab only (`sessionStorage`).
 */
export function useRememberOutsideManage() {
  const { pathname, search, hash } = useLocation()
  useEffect(() => {
    if (isAdminPath(pathname)) return
    try { sessionStorage.setItem(KEY, `${pathname}${search}${hash}`) } catch { /* not kept: the lit Manage goes Home */ }
  }, [pathname, search, hash])
}

/** The page the person came to Manage from, or Home when it is not known (opened straight at /admin). */
export function cameFromBeforeManage(): string {
  try { return sessionStorage.getItem(KEY) ?? '/' } catch { return '/' }
}
