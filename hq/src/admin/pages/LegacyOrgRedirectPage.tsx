import { Navigate, useLocation } from 'react-router'
import { NotFoundPage } from '../../notFound/NotFoundPage'
import { adminPathFor } from '../adminPaths'

/** A former /org address (settings, infrastructure, people, agents): it moved under /admin, and its query and anchor go with it. Any other has no page. */
export function LegacyOrgRedirectPage() {
  const { pathname, search, hash } = useLocation()
  const moved = adminPathFor(pathname)
  return moved ? <Navigate to={`${moved}${search}${hash}`} replace /> : <NotFoundPage />
}
