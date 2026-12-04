import { useEffect, useMemo } from 'react'
import { useQuery, getSpace, getSpaces } from 'wasp/client/operations'
import { isFinal } from '@agenthix/ui/attention'
import type { PlaceNav } from './placeNavTypes'
import { YOUR_SPACE_NAME, spaceHref, spaceNavOf, type SpaceNavView } from '../components/sidebar/spaceNav'
import { rememberLastSpace } from '../components/sidebar/spaceChoices'

type SpaceListed = { id: string; key: string; name: string; kind: 'TEAM' | 'PERSON' }

/**
 * The menu's frame while the space's view is not in: its header (the name ▾, the switcher, named from the list of
 * spaces when that is held) and, while the view is being read, rows drawn as a skeleton; when the read failed, no
 * rows, the page saying why. The frame keeps its place, so the page does not jump when the view comes (§6).
 */
export function pendingSpaceNav(address: { key: string | null; section: string }, listed: SpaceListed | undefined, failed: boolean): PlaceNav {
  const own = address.key === null
  return {
    kind: 'spaceGroup',
    id: listed?.id ?? null,
    name: own ? YOUR_SPACE_NAME : listed?.name ?? 'Spaces',
    homePath: spaceHref({ kind: own ? 'PERSON' : 'TEAM', key: address.key ?? '' }),
    avatarUrl: null,
    sections: [],
    current: address.section,
    ...(failed ? {} : { pending: true }),
  }
}

/**
 * Draws nothing: on a space's address (`/spaces/<key>/<section>`, `/space/<section>`) it reads the viewer's view of
 * that space and hands the shell its menu, built from the sections the server sends (N4, N5), and keeps the space as
 * the one last opened (N3). While the view is being read, or could not be, the menu's frame stays (`pendingSpaceNav`);
 * a space that is not there for the viewer has no menu: the page says so.
 */
export function AddressSpaceNav({ address, onNav }: {
  address: { key: string | null; section: string }
  onNav: (nav: PlaceNav | null) => void
}) {
  const { data, error } = useQuery(getSpace, { key: address.key })
  const view = data as SpaceNavView | undefined
  const notThere = !view && !!error && isFinal(error)
  // The list the switcher reads, held already in most cases: it names the space before its own view is in.
  const { data: spaces } = useQuery(getSpaces, undefined, { enabled: !view && !notThere })
  const listed = address.key === null ? undefined : (spaces as SpaceListed[] | undefined)?.find(s => s.kind === 'TEAM' && s.key === address.key)
  // By value: a view read again with nothing changed draws nothing new.
  const navKey = JSON.stringify(view ? spaceNavOf(view, address.section) : notThere ? null : pendingSpaceNav(address, listed, !!error))
  const nav = useMemo(() => JSON.parse(navKey) as PlaceNav | null, [navKey])
  const id = view?.id
  const key = view?.key
  const kind = view?.kind

  useEffect(() => { onNav(nav) }, [nav, onNav])
  useEffect(() => () => onNav(null), [onNav])
  useEffect(() => {
    if (id && key && kind) rememberLastSpace({ id, key, kind })
  }, [id, key, kind])

  return null
}
