import { useEffect } from 'react'
import { useAuth } from 'wasp/client/auth'
import { AppLayout } from '../shared/layouts/AppLayout'
import { takeReturnPath } from '../shared/returnAfterSignIn'
import { NOT_FOUND_CRUMB, NotFound } from './NotFound'
import { NO_PAGE } from './notFoundWords'

/** Any address the app has no page for. Someone not signed in is told the same, with the way to sign in, and no frame. */
export function NotFoundPage() {
  const { data: user, isLoading } = useAuth()
  const signedOut = !isLoading && !user
  // An address with no page is no place to come back to after signing in.
  useEffect(() => {
    if (!signedOut) return
    return () => { takeReturnPath(window.sessionStorage) }
  }, [signedOut])
  if (isLoading) return null
  if (signedOut) {
    return (
      <main className="min-h-screen bg-surface-0">
        <NotFound words={{ ...NO_PAGE, way: { label: 'Sign in', href: '/login' } }} />
      </main>
    )
  }
  return <AppLayout breadcrumbs={[NOT_FOUND_CRUMB]}><NotFound words={NO_PAGE} /></AppLayout>
}
