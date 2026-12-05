import { Link } from 'react-router'
import { useQuery, getSpace, getMyPersonalProject, getProjectByKey } from 'wasp/client/operations'
import { isFinal } from '@agenthix/ui/attention'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { PlaceSections } from '../sidebar/PlacePanel'
import { SpaceSwitcherButton } from '../sidebar/SpaceSwitcher'
import { readLastSpace } from '../sidebar/spaceChoices'
import { ALL_SPACES_HREF, YOUR_SPACE_HREF, spaceAddressOf, spaceNavOf, type SpaceNavView } from '../sidebar/spaceNav'
import { PanelBody, PanelChrome, PanelFoot, PanelHeader } from './PanelChrome'
import { FOOT_LINK, FailedPanel, LoadingPanel, NAME_BUTTON, PlaceName, useHoldWhileSwitching } from './panelParts'
import { useSlotPanel } from './SlotContext'
import { useYourSpaceNav } from './yourSpaceMenu'
import { yourSpaceNav } from './yourSpaceNav'

const TITLE = 'Spaces'

function AllSpacesFoot() {
  return <PanelFoot><Link to={ALL_SPACES_HREF} className={FOOT_LINK}>All spaces →</Link></PanelFoot>
}

/**
 * One space's panel (L5): its name ▾, the space switcher, opening to the right of the panel (L6), where a team space is
 * pinned; keep-open; then the space's menu as the server's view of it allows; All spaces once, at the foot.
 */
function SpaceMenuPanel({ nav }: { nav: PlaceNav }) {
  const onSwitcher = useHoldWhileSwitching()
  return (
    <PanelChrome label={`${nav.name} menu`}>
      <PanelHeader
        name={
          <SpaceSwitcherButton currentId={nav.id} label={`${nav.name}, switch space`} className={NAME_BUTTON} side="right" onOpenChange={onSwitcher}>
            <PlaceName nav={nav} switches />
          </SpaceSwitcherButton>
        }
      />
      <PanelBody><PlaceSections nav={nav} /></PanelBody>
      <AllSpacesFoot />
    </PanelChrome>
  )
}

/**
 * A space read from the server for the viewer (R3): the space of the address, else the one last opened, else Your
 * space. One the server says is not there is never named: the panel shows Your space instead (P4).
 */
function SpaceFromServer({ spaceKey, section, named }: { spaceKey: string | null; section: string; named: boolean }) {
  const query = useQuery(getSpace, { key: spaceKey })
  const view = query.data as SpaceNavView | undefined
  if (!view && query.error) {
    if (isFinal(query.error) && spaceKey !== null) return <SpaceFromServer spaceKey={null} section="" named={false} />
    // "This space" only for the one the address names; else the space the person did not name is said by its kind.
    const what = named ? 'This space' : spaceKey === null ? 'Your space' : 'The space you were last in'
    return <FailedPanel title={TITLE} what={what} error={query.error} retry={() => { void query.refetch() }} foot={<AllSpacesFoot />} />
  }
  if (!view) return <LoadingPanel title={TITLE} />
  if (view.kind === 'PERSON') return <YourSpaceMenuPanel section={section} />
  return <SpaceMenuPanel nav={spaceNavOf(view, section)} />
}

/**
 * Your space's own page, before it has handed its menu: Loading…, never another space's in the meantime. The page reads
 * Your space as these two reads (the same answers, from the same cache); when either fails, the panel says so, with
 * Try again (P16, P17), rather than Loading… for ever.
 */
function YourSpaceFromPage() {
  const personal = useQuery(getMyPersonalProject)
  const key = (personal.data as { key?: string } | undefined)?.key
  const project = useQuery(getProjectByKey, key ? { key } : undefined, { enabled: !!key })
  const failed = personal.error ? personal : project.error ? project : null
  if (failed) return <FailedPanel title={TITLE} what="Your space" error={failed.error} retry={() => { void failed.refetch() }} foot={<AllSpacesFoot />} />
  return <LoadingPanel title={TITLE} />
}

/** Your space, wherever the panel shows it: the one menu its own page draws (S1); until read, as on its page. */
function YourSpaceMenuPanel({ section }: { section: string }) {
  const nav = useYourSpaceNav(section)
  return nav ? <SpaceMenuPanel nav={nav} /> : <YourSpaceFromPage />
}

const keyOfHref = (href: string): string | null => (href === YOUR_SPACE_HREF ? null : spaceAddressOf(href)?.key ?? null)

/**
 * The Spaces panel (places.md §2): one space at a time. Your space's own page hands the shell its menu; everywhere
 * else the space is read from the server, and Your space is drawn with that same menu, so it never changes shape.
 */
export function SpacesPanel() {
  const { pageNav, pathname } = useSlotPanel()
  if (pageNav?.kind === 'space') return <SpaceMenuPanel nav={yourSpaceNav(pageNav)} />
  // Your space's own page, before it has handed its menu: never another space's in the meantime.
  if (pathname === YOUR_SPACE_HREF) return <YourSpaceFromPage />
  const address = spaceAddressOf(pathname)
  if (address) return <SpaceFromServer key={`a:${address.key ?? ''}`} spaceKey={address.key} section={address.section} named={address.key !== null} />
  const last = readLastSpace()
  const spaceKey = last ? keyOfHref(last.href) : null
  return <SpaceFromServer key={`l:${spaceKey ?? ''}`} spaceKey={spaceKey} section="" named={false} />
}
