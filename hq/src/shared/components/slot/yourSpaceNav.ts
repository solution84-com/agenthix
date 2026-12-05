/**
 * Your space's one menu (L5, S1): the menu Your space's own page draws (its Overview, Conversations and its tools, as
 * the person's own place), with its Projects, wherever the Spaces panel shows Your space, so the panel never changes
 * shape between that page, All spaces and a rest on the rail.
 */
import { CONVERSATIONS_SECTION } from '../../../places/placeSections'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { spaceHref } from '../sidebar/spaceNav'

const PROJECTS_SECTION = 'projects'

/** Your space's page menu, with its Projects after Conversations (its own page, `/space/projects`). */
export function yourSpaceNav(nav: PlaceNav): PlaceNav {
  if (nav.sections.some((s) => s.id === PROJECTS_SECTION)) return nav
  const at = nav.sections.findIndex((s) => s.id === CONVERSATIONS_SECTION) + 1
  const projects = { id: PROJECTS_SECTION, label: 'Projects', href: spaceHref({ kind: 'PERSON', key: '' }, PROJECTS_SECTION), group: null }
  return { ...nav, sections: [...nav.sections.slice(0, at), projects, ...nav.sections.slice(at)] }
}
