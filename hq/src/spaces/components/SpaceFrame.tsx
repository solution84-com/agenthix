import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useQuery, getSpace } from 'wasp/client/operations'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import type { Breadcrumb } from '../../shared/layouts/ScreenBar'
import { PinButton } from '../../pins/components/PinButton'
import { useRecordOpen } from '../../navigation/useRecordOpen'
import { ALL_SPACES_HREF, YOUR_SPACE_HREF, spaceHref } from '../../shared/components/sidebar/spaceNav'
import type { SpaceSection, SpaceViewOf } from '../spaceView'
import { NOT_FOUND_CRUMB, NotFound } from '../../notFound/NotFound'
import { listedUnder, noRecord } from '../../notFound/notFoundWords'

const SECTION_LABEL: Record<SpaceSection, string> = { overview: 'Overview', projects: 'Projects', people: 'People', settings: 'Settings' }

/**
 * A space's breadcrumb starts with the space (N18, D2.7), as a project's does: the space, then the section. Its length
 * is known from the address before the space is read, so it does not move when the read lands; the name waits.
 */
function crumbsOf(spaceKey: string | null, view: SpaceViewOf | undefined, section: SpaceSection, failed: boolean): Breadcrumb[] {
  // A space that could not be read, or is not there, is no place to start from: the way on is All spaces.
  if (failed && !view) return [{ label: 'Spaces', href: ALL_SPACES_HREF }]
  const space: Breadcrumb = spaceKey === null || view?.kind === 'PERSON'
    ? { label: 'Your space', href: YOUR_SPACE_HREF }
    : { label: view?.name ?? '…', href: view ? spaceHref(view, 'overview') : `${ALL_SPACES_HREF}/${encodeURIComponent(spaceKey)}` }
  return [space, { label: SECTION_LABEL[section] }]
}

/** The page skeleton a space's page shows while it is read (§6). */
function Skeleton() {
  return (
    <div data-testid="space-skeleton" aria-busy="true" aria-label="Loading…" className="space-y-3 px-4 py-6 lg:px-8">
      <div className="h-4 w-2/3 animate-pulse rounded bg-surface-2" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-surface-2" />
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map(i => <div key={i} className="h-24 animate-pulse rounded-xl bg-surface-2" />)}
      </div>
    </div>
  )
}

/**
 * Holds the page while something on it must not be taken away (New project's dialog, open): a re-read that takes the
 * section away from the viewer then sends them to the Overview only once it is closed, never under their typing.
 */
const HoldPage = createContext<(holding: boolean) => void>(() => {})

/** Keeps the space's page where it is while `holding` is true. */
export function useHoldSpacePage(holding: boolean) {
  const hold = useContext(HoldPage)
  useEffect(() => {
    if (!holding) return
    hold(true)
    return () => hold(false)
  }, [holding, hold])
}

/** One read of a space for the viewer: what hq built for them (spaces spec S16), and nothing worked out here. */
export function useSpaceView(key: string | null) {
  const query = useQuery(getSpace, { key })
  const read = useBackgroundRead(query, { what: 'The space' })
  const notFound = query.data === undefined && !!query.error && isFinal(query.error)
  return { view: query.data as SpaceViewOf | undefined, read, refetch: query.refetch, notFound }
}

/**
 * Every space page's frame: the read, its skeleton and failure, the breadcrumb, a team space's pin, and the section gate. A section the
 * view does not have goes to the space's Overview, which says how the viewer stands, once nothing holds the page; a person space's page is drawn
 * only at Your space's own address. The space's menu beside the rail is the shell's, from `view.sections`.
 */
export function SpaceFrame({ spaceKey, section, action, children }: {
  /** The space's key from the address; null for Your space. */
  spaceKey: string | null
  section: SpaceSection
  /** The title block's control (New project, New …), given the view. */
  action?: (view: SpaceViewOf) => ReactNode
  children: (view: SpaceViewOf) => ReactNode
}) {
  const { view, read, notFound } = useSpaceView(spaceKey)
  const [held, setHeld] = useState(false)
  // A team space's open goes to HQ, the switchers' Recent (navigation L13); Your space is never recent.
  useRecordOpen('SPACE', view?.kind === 'TEAM' ? view.id : undefined)
  if (view && view.kind === 'PERSON' && spaceKey !== null) return <Navigate to={spaceHref(view, section)} replace />
  if (view && !view.sections.includes(section) && !held) return <Navigate to={spaceHref(view, 'overview')} replace />

  const title = view ? (view.kind === 'PERSON' ? 'Your space' : view.name) : undefined
  // A team space's pin, right of its title, whatever the viewer's standing, so one found through All spaces can be pinned
  // (N6a); on a phone the only place it is pinned from. Your space is always pinned and has none.
  const pin = view?.kind === 'TEAM'
    ? <PinButton kind="SPACE" itemId={view.id} says={{ pin: `Pin ${view.name}`, unpin: `Unpin ${view.name}` }} />
    : undefined
  const pageAction = view && action ? action(view) : null
  return (
    <HoldPage.Provider value={setHeld}>
      <AppLayout
        breadcrumbs={notFound ? [listedUnder('space'), NOT_FOUND_CRUMB] : crumbsOf(spaceKey, view, section, read.failedWithoutData)}
        title={title}
        titlePin={pin}
        subtitle={view && section !== 'overview' ? SECTION_LABEL[section] : undefined}
        action={pageAction ?? undefined}
      >
        {view
          ? <div className="space-y-6 px-4 py-6 lg:px-8">{read.nudge}{children(view)}</div>
          : notFound
            // A key that names nothing (§6): said, with the way on to every space.
            ? <NotFound words={noRecord('space', spaceKey ?? undefined)} />
            : read.failedWithoutData
            ? <div className="px-4 py-6 lg:px-8">{read.nudge}</div>
            : <Skeleton />}
      </AppLayout>
    </HoldPage.Provider>
  )
}
