import { useMemo } from 'react'
import { BackButton, MenuButton, TopBar, TopBarTitle } from '../../shared/layouts/TopBar'
import { useNavDrawer } from '../../shared/context/NavDrawerContext'
import { AGENTS_LAYER } from '../../shared/components/slot/phoneLayers'
import type { PlaceNav, PlaceNavKind } from '../../shared/layouts/placeNavTypes'
import type { PhoneAction } from '../../shared/layouts/phoneActions'
import type { PlaceDrill } from '../placeCrumb'
import { spaceSectionLabel } from '../../shared/components/sidebar/spaceNav'

/** The drawer's second layer a place's menu is in: a project's in Projects, a space's in Spaces, an agent's in Agents. */
export function drawerLayerOf(kind: PlaceNavKind): string {
  return kind === 'project' ? 'projects' : kind === 'agent' ? AGENTS_LAYER : 'spaces'
}

/**
 * Below `lg`, inside a place: on a project's or your space's section ☰ (the app's menu), and ‹ Back on a view opened
 * inside a section (a task, a run, a routine) or on an agent's page; the section's name with the place's under it, then
 * the chat and the ⋯. Under the title, the place's name (on a view inside a section, then the section's). The section's add (New task) is the ⋯'s first item, and its last opens
 * the one drawer straight on the place's menu, its second layer (L16), which is the only way to it where ‹ Back leads.
 */
export function PlaceDrillMobileHeader({ nav, backHref, title, add }: {
  nav: PlaceNav
  /** Where ‹ goes: the list the place sits in, or the section's list when a view inside it is open. */
  backHref: string
  /** The open view's name (a task's key), in place of the section's. */
  title?: string
  /** The section's add (New task), the first of the ⋯'s actions rather than a button in the content. */
  add?: PlaceDrill['add']
}) {
  const { openDrawer } = useNavDrawer()

  // A space's menu still being read has no rows yet: its section is named from the address.
  const section = nav.sections.find((s) => s.id === nav.current)?.label
    ?? (nav.kind === 'spaceGroup' ? spaceSectionLabel(nav.current) : undefined) ?? 'Overview'
  const leading = nav.kind !== 'agent' && !title ? <MenuButton /> : <BackButton to={backHref} />
  const actions = useMemo<PhoneAction[]>(() => (add ? [{ label: add.label, onSelect: add.onClick }] : []), [add])

  return (
    <TopBar leading={leading} actions={actions} placeMenu={{ name: nav.name, onOpen: () => openDrawer(drawerLayerOf(nav.kind)) }}>
      <TopBarTitle title={title ?? section} under={title ? `${nav.name} · ${section}` : nav.name} />
    </TopBar>
  )
}
