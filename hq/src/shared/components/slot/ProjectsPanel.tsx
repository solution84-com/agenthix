import { useEffect } from 'react'
import { useQuery, getProjectByKey } from 'wasp/client/operations'
import { isFinal } from '@agenthix/ui/attention'
import { TASKS_SECTIONS } from '../../../projects/place/placeKind'
import { retryUnlessDenied } from '../../../projects/place/retryUnlessDenied'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { FindProjectButton } from '../sidebar/FindProject'
import { PlaceSections } from '../sidebar/PlacePanel'
import { PanelBody, PanelChrome, PanelHeader } from './PanelChrome'
import { FailedPanel, LoadingPanel, NAME_BUTTON, PlaceName, useHoldWhileSwitching } from './panelParts'
import { ProjectsBeforeAny } from './ProjectsBeforeAny'
import { useSlotPanel } from './SlotContext'

const TITLE = 'Projects'

/** The project of an address: `/projects/<key>…`; none on the Projects list. */
export function projectKeyOf(pathname: string): string | null {
  const m = /^\/projects\/([^/?#]+)/.exec(pathname)
  return m ? decodeURIComponent(m[1]) : null
}

/**
 * A project's menu in the slot (L8), as today's: its name ▾ (Find a project, opening to the right of the panel, L9,
 * where the project is pinned), keep-open, then its sections.
 */
function ProjectMenuPanel({ nav }: { nav: PlaceNav }) {
  const onSwitcher = useHoldWhileSwitching()
  return (
    <PanelChrome label={`${nav.name} menu`}>
      <PanelHeader
        name={
          <FindProjectButton nav={nav} label={`${nav.name}, find a project`} className={NAME_BUTTON} side="right" onOpenChange={onSwitcher}>
            <PlaceName nav={nav} switches />
          </FindProjectButton>
        }
      />
      <PanelBody><PlaceSections nav={nav} /></PanelBody>
    </PanelChrome>
  )
}

/**
 * A project the panel shows beside a page that is not its own, or before its page has said what it is: the server is
 * asked again for the viewer on every open (R3). Until it answers, the menu this page session last had stays (P4b);
 * a project the server says is not there is dropped at once and never named (P4, T1, T2).
 */
function ProjectFromServer({ projectKey, held, onGone }: { projectKey: string; held: PlaceNav | null; onGone: () => void }) {
  const query = useQuery(getProjectByKey, { key: projectKey }, { retry: retryUnlessDenied })
  const gone = !!query.error && isFinal(query.error)
  useEffect(() => { if (gone) onGone() }, [gone, onGone])
  if (gone) return <ProjectsBeforeAny />
  if (query.error && !query.data && !held) {
    return <FailedPanel title={TITLE} what="This project" error={query.error} retry={() => { void query.refetch() }} />
  }
  const project = query.data as { id?: string; name?: string; seesWork?: boolean } | undefined
  if (!held) {
    if (!project?.id || !project.name) return <LoadingPanel title={TITLE} />
    // A page of the project that hands the shell no menu (a board at its own address): the project, and its Overview.
    return <ProjectMenuPanel nav={bareProjectNav(projectKey, project.id, project.name)} />
  }
  // Made a Viewer or a Planner meanwhile, they have the tasks' side of the menu that was kept, and nothing of the work's.
  const sections = project?.seesWork === false ? held.sections.filter(s => TASKS_SECTIONS.has(s.id)) : held.sections
  return <ProjectMenuPanel nav={{ ...held, name: project?.name ?? held.name, sections }} />
}

const NOOP = () => {}

/** A project known only by the server's answer: its name and its Overview, until one of its pages hands its menu. */
export function bareProjectNav(key: string, id: string, name: string): PlaceNav {
  const homePath = `/projects/${encodeURIComponent(key)}`
  return { kind: 'project', id, name, homePath, avatarUrl: null, current: '', sections: [{ id: 'overview', label: 'Overview', href: homePath, group: null }] }
}

const keyOfNav = (nav: PlaceNav | null): string | null => (nav ? projectKeyOf(nav.homePath) : null)

/**
 * The Projects panel (places.md §3): the project of the page you are on, else the last one you opened in this page
 * session, else, before any, Find a project and the projects you can see (L10).
 */
export function ProjectsPanel() {
  const { pageNav, pathname, remembered, forget } = useSlotPanel()
  if (pageNav?.kind === 'project') return <ProjectMenuPanel nav={pageNav} />
  const addressKey = projectKeyOf(pathname)
  if (addressKey) {
    const held = keyOfNav(remembered) === addressKey ? remembered : null
    return <ProjectFromServer key={addressKey} projectKey={addressKey} held={held} onGone={held ? forget : NOOP} />
  }
  const rememberedKey = keyOfNav(remembered)
  if (remembered && rememberedKey) {
    return <ProjectFromServer key={rememberedKey} projectKey={rememberedKey} held={{ ...remembered, current: '' }} onGone={forget} />
  }
  return <ProjectsBeforeAny />
}
