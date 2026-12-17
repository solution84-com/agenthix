/**
 * The admin area is every address under /admin, read as the router reads it: each segment decoded (a malformed one
 * leaves the whole path as it is) and letters in any case, so no address draws an admin page outside the admin gate.
 */
export function isAdminPath(pathname: string): boolean {
  const path = routerPath(pathname).toLowerCase()
  return path === '/admin' || path.startsWith('/admin/')
}

function routerPath(pathname: string): string {
  try {
    return pathname.split('/').map(segment => decodeURIComponent(segment).replace(/\//g, '%2F')).join('/')
  } catch {
    return pathname
  }
}

/**
 * Where a former /org address now lives, or null when it did not move. Teams did not: a member still sees them
 * from the main frame, and an admin manages them at /admin/teams.
 */
export function adminPathFor(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/org/dashboard') return '/admin'
  if (path === '/org/settings/sites') return '/admin/sites-for-projects'
  const sites = /^\/org\/settings\/where-work-runs(\/.*)?$/.exec(path)
  if (sites) return `/admin/where-work-runs${sites[1] ?? ''}`
  const moved = /^\/org\/(people|agents|settings|infrastructure)(\/.*)?$/.exec(path)
  return moved ? `/admin/${moved[1]}${moved[2] ?? ''}` : null
}

/** The teams pages in the frame the person is in: a member's view, or the admin area's. */
export function teamsBase(pathname: string): string {
  return isAdminPath(pathname) ? '/admin/teams' : '/org/teams'
}
