import { Link, useLocation } from 'react-router'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import type { ListPlaceItem } from '@agenthix/core'
import { PROJECT_PARAM, ROADMAP_HREF, roadmapHref, roadmapModeOf } from '../../../projects/planning/paths'
import { projectLabel } from '../../../projects/planning/roadmapProjects'
import { useRoadmapProjects } from '../../../projects/planning/useRoadmapProjects'
import { PLACE_ICONS } from '../sidebar/placeIcons'
import { YOUR_SPACE_MARK } from '../sidebar/spaceNav'
import { ListGroup } from './ListPanelRows'
import { PanelBody, PanelChrome } from './PanelChrome'
import { FailedPanel, LoadingPanel, TitleHeader } from './panelParts'
import { useSlotPanel } from './SlotContext'

const TITLE = 'Roadmap'
const AllIcon = PLACE_ICONS.roadmap

/** The Roadmap panel (roadmap.md RD1): every project's roadmap at once, then each project the person can open. A choice keeps Cards or Flow. */
export function RoadmapPanel() {
  const { query, projects } = useRoadmapProjects()
  const { mode: panelMode } = useSlotPanel()
  const { pathname, search } = useLocation()
  const here = pathname === ROADMAP_HREF
  const params = new URLSearchParams(search)
  const mode = here ? roadmapModeOf(params) : 'cards'
  const all = here && !params.has(PROJECT_PARAM)
  const phone = panelMode === 'drawer'
  if (!projects) {
    return query.error
      ? <FailedPanel title={TITLE} what="Your projects" error={query.error} retry={() => { void query.refetch() }} />
      : <LoadingPanel title={TITLE} />
  }
  const items = projects.map((p): ListPlaceItem => ({
    id: p.personalSpace ? YOUR_SPACE_MARK : p.id, name: projectLabel(p), href: roadmapHref({ projectKey: p.key, mode }), projectKey: p.key, projectName: null, openedAt: null,
  }))
  return (
    <PanelChrome label={`${TITLE} menu`}>
      <TitleHeader title={TITLE} />
      <PanelBody>
        <Link
          to={roadmapHref({ mode })} aria-current={all ? 'page' : undefined}
          className={`flex items-center gap-2 rounded-lg px-2 ${phone ? 'py-2.5' : 'py-1.5'} text-body ${all ? ROW_CHOSEN : ROW_ITEM} ${FOCUS_RING_INSET}`}
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-text-secondary"><AllIcon size={13} aria-hidden /></span>
          <span className="truncate">All projects</span>
        </Link>
        {items.length > 0 && <ListGroup heading="Projects" label="Projects" items={items} look={{ kind: 'PROJECT', pinnable: () => false, avatars: true, phone }} />}
      </PanelBody>
    </PanelChrome>
  )
}
