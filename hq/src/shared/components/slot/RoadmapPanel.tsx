import { useLocation } from 'react-router'
import { PROJECT_PARAM, ROADMAP_HREF, roadmapModeOf } from '../../../projects/planning/paths'
import { useRoadmapProjects } from '../../../projects/planning/useRoadmapProjects'
import { PanelBody, PanelChrome } from './PanelChrome'
import { FailedPanel, LoadingPanel, TitleHeader } from './panelParts'
import { RoadmapProjects } from './RoadmapProjects'
import { useSlotPanel } from './SlotContext'

const TITLE = 'Roadmap'

/** The Roadmap panel (roadmap.md RD1): every project's roadmap at once, or one project's, found by name. A choice keeps Cards, Flow or Timeline. */
export function RoadmapPanel() {
  const { query, projects } = useRoadmapProjects()
  const { mode: panelMode } = useSlotPanel()
  const { pathname, search } = useLocation()
  const here = pathname === ROADMAP_HREF
  const params = new URLSearchParams(search)
  const mode = here ? roadmapModeOf(params) : 'cards'
  const chosen = params.get(PROJECT_PARAM)
  if (!projects) {
    return query.error
      ? <FailedPanel title={TITLE} what="Your projects" error={query.error} retry={() => { void query.refetch() }} />
      : <LoadingPanel title={TITLE} />
  }
  return (
    <PanelChrome label={`${TITLE} menu`}>
      <TitleHeader title={TITLE} />
      <RoadmapProjects
        projects={projects} mode={mode} phone={panelMode === 'drawer'} chosenId={here ? (chosen ? projects.find(p => p.key === chosen)?.id : null) : undefined} Body={PanelBody}
      />
    </PanelChrome>
  )
}
